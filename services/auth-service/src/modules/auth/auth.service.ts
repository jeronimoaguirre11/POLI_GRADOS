import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import axios from 'axios';
import * as bcrypt from 'bcrypt';
import { isEmail } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ActualizarPerfilDto } from './dto/actualizar-perfil.dto.js';
import { CrearCoordinadorDto } from './dto/crear-coordinador.dto.js';
import { CrearDocenteDto } from './dto/crear-docente.dto.js';
import { ActualizarCuentaDto } from './dto/actualizar-cuenta.dto.js';
import { PASSWORD_REGEX } from './dto/password.validation.js';
import type { JwtPayload } from '../../common/guards/jwt-auth.guard.js';

type RolUsuario = 'ESTUDIANTE' | 'EMPRESA' | 'COORDINADOR' | 'DOCENTE' | 'SUPERADMIN';

// Datos que se pueden mostrar de un usuario: nunca incluye el password.
const SELECCION_PUBLICA = {
  id: true,
  nombre: true,
  email: true,
  rol: true,
  activo: true,
  createdAt: true,
} as const;

export const MENSAJE_CUENTA_DESACTIVADA =
  'Tu cuenta está desactivada. Comunícate con el administrador de la plataforma.';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
  ) {}

  private headersInternos() {
    return { 'x-internal-key': process.env.INTERNAL_API_KEY ?? '' };
  }

  // Registro publico: solo devuelve un mensaje (no expone datos del usuario).
  async register(dto: RegisterDto) {
    await this.crearCuentaConPerfil(dto);
    return { message: 'Usuario registrado exitosamente' };
  }

  // Lo usa el super administrador (via administracion-service) para crear
  // estudiantes y empresas con su perfil completo. Devuelve el usuario creado.
  async registrarDesdeAdministracion(dto: RegisterDto) {
    return this.crearCuentaConPerfil(dto);
  }

  private async crearCuentaConPerfil(dto: RegisterDto) {
    const existente = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });

    if (existente) {
      throw new ConflictException('Ya existe un usuario con ese email');
    }

    if (
      dto.rol === 'EMPRESA' &&
      (!dto.nombreEmpresa || !dto.nit || !dto.sector)
    ) {
      throw new BadRequestException(
        'Para registrar una cuenta de empresa se requiere nombreEmpresa, nit y sector',
      );
    }

    if (dto.rol === 'ESTUDIANTE' && (!dto.codigo || !dto.programa)) {
      throw new BadRequestException(
        'Para registrar una cuenta de estudiante se requiere codigo y programa',
      );
    }

    const passwordHasheada = await bcrypt.hash(dto.password, 10);

    // Antes esto y la creacion de Empresa/Estudiante iban en un solo
    // prisma.$transaction. Ahora Empresa/Estudiante viven en otra base de
    // datos (otro microservicio), asi que ya no se puede hacer atomico con
    // una transaccion de Prisma: se crea el Usuario aqui y se avisa al otro
    // servicio por HTTP. Si esa llamada falla, se deshace el Usuario
    // (compensacion simple).
    const usuario = await this.prisma.usuario.create({
      data: {
        email: dto.email,
        password: passwordHasheada,
        nombre: dto.nombre,
        rol: dto.rol,
      },
    });

    try {
      if (dto.rol === 'EMPRESA') {
        await axios.post(
          `${process.env.EMPRESAS_SERVICE_URL}/internal/empresas`,
          {
            usuarioId: usuario.id,
            nombreEmpresa: dto.nombreEmpresa,
            nit: dto.nit,
            sector: dto.sector,
          },
          { headers: this.headersInternos() },
        );
      }

      if (dto.rol === 'ESTUDIANTE') {
        await axios.post(
          `${process.env.ESTUDIANTES_SERVICE_URL}/internal/estudiantes`,
          {
            usuarioId: usuario.id,
            codigo: dto.codigo,
            programa: dto.programa,
            semestre: dto.semestre ?? null,
          },
          { headers: this.headersInternos() },
        );
      }
    } catch (error: any) {
      await this.prisma.usuario.delete({ where: { id: usuario.id } });

      if (error?.response?.status === 409) {
        throw new ConflictException('Ya existe un perfil con ese codigo o NIT');
      }
      throw new BadRequestException(
        'No se pudo crear el perfil del usuario, intenta de nuevo',
      );
    }

    const { password: _, ...usuarioSinPassword } = usuario;
    return usuarioSinPassword;
  }

  // Envia un inicio de sesion (exitoso o fallido) a auditoria-service. El
  // gateway no puede saber quien intento entrar, por eso lo registra auth.
  // Nunca guarda la contrasena y nunca frena ni rompe el login.
  private registrarInicioSesion(evento: {
    email: string;
    usuarioId?: string;
    rol?: string;
    exito: boolean;
    estado: number;
    detalle?: string;
    ip?: string;
  }) {
    const destino = process.env.AUDITORIA_SERVICE_URL;
    if (!destino) return;

    axios
      .post(
        `${destino}/internal/eventos`,
        {
          ...evento,
          email: evento.email.slice(0, 100),
          accion: evento.exito ? 'Iniciar sesión' : 'Intento fallido de inicio de sesión',
          metodo: 'POST',
          ruta: '/auth/login',
          servicio: 'auth',
        },
        { headers: this.headersInternos(), timeout: 3000 },
      )
      .catch(() => undefined);
  }

  async login(dto: LoginDto, contexto: { ip?: string } = {}) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });

    const fallo = (detalle: string, mensaje = 'Credenciales invalidas') => {
      this.registrarInicioSesion({
        email: dto.email,
        usuarioId: usuario?.id,
        rol: usuario?.rol,
        exito: false,
        estado: 401,
        detalle,
        ip: contexto.ip,
      });
      return new UnauthorizedException(mensaje);
    };

    if (!usuario) {
      throw fallo('El correo no está registrado');
    }

    const passwordValida = await bcrypt.compare(dto.password, usuario.password);

    if (!passwordValida) {
      throw fallo('Contraseña incorrecta');
    }

    // Se revisa despues de validar la contraseña para no revelar a un
    // tercero si un correo existe o si su cuenta esta desactivada.
    if (!usuario.activo) {
      throw fallo('Cuenta desactivada', MENSAJE_CUENTA_DESACTIVADA);
    }

    const payload = { sub: usuario.id, email: usuario.email, rol: usuario.rol };
    const token = await this.jwtService.signAsync(payload);

    this.registrarInicioSesion({
      email: usuario.email,
      usuarioId: usuario.id,
      rol: usuario.rol,
      exito: true,
      estado: 200,
      ip: contexto.ip,
    });

    return { token };
  }

  async obtenerPerfil(payload: JwtPayload) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      select: { nombre: true, email: true, rol: true, activo: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Todas las apps llaman a /auth/me al cargar: asi, una cuenta que el
    // administrador desactiva queda fuera en cuanto recarga cualquier pagina.
    if (!usuario.activo) {
      throw new UnauthorizedException(MENSAJE_CUENTA_DESACTIVADA);
    }

    const { activo: _, ...perfil } = usuario;
    return perfil;
  }

  // Los coordinadores no se pueden crear desde /auth/register. Este metodo
  // solo se expone por la ruta interna protegida con x-internal-key y fija el
  // rol en servidor, por lo que el cliente no puede elevar sus privilegios.
  async crearCoordinador(dto: CrearCoordinadorDto) {
    return this.crearCuentaSinPerfil(dto, 'COORDINADOR');
  }

  private async crearCuentaSinPerfil(dto: CrearCoordinadorDto, rol: 'COORDINADOR') {
    const existente = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });

    if (existente) {
      throw new ConflictException('Ya existe un usuario con ese email');
    }

    try {
      const usuario = await this.prisma.usuario.create({
        data: {
          nombre: dto.nombre,
          email: dto.email,
          password: await bcrypt.hash(dto.password, 10),
          rol,
        },
      });

      const { password: _, ...usuarioSinPassword } = usuario;
      return usuarioSinPassword;
    } catch (error: any) {
      // La verificacion anterior mejora el mensaje habitual, y capturar P2002
      // tambien cubre dos solicitudes concurrentes con el mismo correo.
      if (error?.code === 'P2002') {
        throw new ConflictException('Ya existe un usuario con ese email');
      }
      throw error;
    }
  }

  async crearDocente(dto: CrearDocenteDto) {
    const existente = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });

    if (existente) {
      throw new ConflictException('Ya existe un usuario con ese email');
    }

    const usuario = await this.prisma.usuario.create({
      data: {
        nombre: dto.nombre,
        email: dto.email,
        password: await bcrypt.hash(dto.password, 10),
        rol: 'DOCENTE',
      },
    });

    try {
      await axios.post(
        `${process.env.DOCENTES_SERVICE_URL}/internal/docentes`,
        {
          usuarioId: usuario.id,
          identificacion: dto.identificacion,
          programa: dto.programa,
          especialidad: dto.especialidad,
        },
        {
          headers: this.headersInternos(),
        },
      );
    } catch (error: any) {
      await this.prisma.usuario.delete({
        where: { id: usuario.id },
      });

      if (error?.response?.status === 409) {
        throw new ConflictException(
          'Ya existe un docente con esa identificación',
        );
      }

      throw new BadRequestException(
        'No se pudo crear el perfil del docente, intenta de nuevo',
      );
    }

    const { password: _, ...usuarioSinPassword } = usuario;
    return usuarioSinPassword;
  }

  // ---------- Administracion de cuentas (solo rutas internas) ----------

  async listarParaAdministracion() {
    return this.prisma.usuario.findMany({
      select: SELECCION_PUBLICA,
      orderBy: [{ createdAt: 'desc' }, { email: 'asc' }],
    });
  }

  async obtenerEstadoCuenta(id: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: { id: true, rol: true, activo: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }
    return usuario;
  }

  // Lo usa el super administrador para corregir nombre o correo de una cuenta.
  // El super administrador edita los suyos desde su propio perfil.
  async actualizarCuenta(id: string, dto: ActualizarCuentaDto) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: { id: true, rol: true, email: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (usuario.rol === 'SUPERADMIN') {
      throw new ForbiddenException(
        'Los datos del super administrador no se editan desde aquí',
      );
    }

    const email = dto.email?.trim();
    if (email && email !== usuario.email) {
      const otro = await this.prisma.usuario.findUnique({ where: { email } });
      if (otro) {
        throw new ConflictException('Ya existe un usuario con ese correo');
      }
    }

    try {
      return await this.prisma.usuario.update({
        where: { id },
        data: {
          ...(dto.nombre !== undefined && { nombre: dto.nombre.trim() }),
          ...(email && { email }),
        },
        select: SELECCION_PUBLICA,
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException('Ya existe un usuario con ese correo');
      }
      throw error;
    }
  }

  // Lo usa el super administrador para asignar una contrasena nueva. La del
  // propio super administrador no se cambia por aqui: se cambia desde su
  // perfil, confirmando la contrasena actual.
  async restablecerPassword(id: string, password: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: { id: true, rol: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (usuario.rol === 'SUPERADMIN') {
      throw new ForbiddenException(
        'La contraseña del super administrador se cambia desde "Cambiar contraseña"',
      );
    }

    await this.prisma.usuario.update({
      where: { id },
      data: { password: await bcrypt.hash(password, 10) },
    });

    return { message: 'Contraseña actualizada correctamente' };
  }

  async cambiarEstadoCuenta(id: string, activo: boolean) {
    const usuario = await this.prisma.usuario.findUnique({ where: { id } });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Solo existe un super administrador (lo crea el sistema al arrancar) y
    // su cuenta nunca se puede desactivar: la plataforma quedaria sin nadie
    // que la administre.
    if (!activo && usuario.rol === 'SUPERADMIN') {
      throw new ConflictException(
        'La cuenta del super administrador no se puede desactivar',
      );
    }

    return this.prisma.usuario.update({
      where: { id },
      data: { activo },
      select: SELECCION_PUBLICA,
    });
  }

  // Crea el UNICO super administrador al arrancar el servicio, con los datos
  // de SUPERADMIN_NOMBRE, SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD. Es la unica
  // forma de crear una cuenta SUPERADMIN: no existe ninguna ruta para crear
  // otra. Si ya existe no hace nada, asi que es seguro en cada arranque.
  async asegurarSuperadminInicial(
    entorno: Record<string, string | undefined> = process.env,
  ): Promise<{ creado: boolean; motivo: string }> {
    const email = entorno.SUPERADMIN_EMAIL?.trim();
    const password = entorno.SUPERADMIN_PASSWORD;
    const nombre = entorno.SUPERADMIN_NOMBRE?.trim() || 'Super administrador';

    if (!email || !password) {
      return { creado: false, motivo: 'sin-configuracion' };
    }

    const yaHaySuperadmin = await this.prisma.usuario.count({
      where: { rol: 'SUPERADMIN' },
    });
    if (yaHaySuperadmin > 0) {
      return { creado: false, motivo: 'ya-existe' };
    }

    // El login exige un correo valido (LoginDto usa @IsEmail): con un valor
    // como "nada" la cuenta se crearia pero nunca podria iniciar sesion.
    if (!isEmail(email)) {
      return { creado: false, motivo: 'email-invalido' };
    }

    if (
      password.length < 8 ||
      password.length > 15 ||
      !PASSWORD_REGEX.test(password)
    ) {
      return { creado: false, motivo: 'password-invalido' };
    }

    const existente = await this.prisma.usuario.findUnique({
      where: { email },
    });
    if (existente) {
      return { creado: false, motivo: 'email-en-uso' };
    }

    await this.prisma.usuario.create({
      data: {
        nombre,
        email,
        password: await bcrypt.hash(password, 10),
        rol: 'SUPERADMIN' satisfies RolUsuario,
      },
    });
    return { creado: true, motivo: 'creado' };
  }

  async actualizarPerfil(payload: JwtPayload, dto: ActualizarPerfilDto) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (!usuario.activo) {
      throw new UnauthorizedException(MENSAJE_CUENTA_DESACTIVADA);
    }

    const cambiaCredenciales =
      dto.email !== undefined || dto.password !== undefined;

    if (cambiaCredenciales) {
      if (!dto.passwordActual) {
        throw new BadRequestException(
          'Debes confirmar tu contraseña actual para cambiar el correo o la contraseña',
        );
      }

      const passwordValida = await bcrypt.compare(
        dto.passwordActual,
        usuario.password,
      );
      if (!passwordValida) {
        throw new UnauthorizedException('La contraseña actual no es correcta');
      }
    }

    if (dto.email && dto.email !== usuario.email) {
      const existente = await this.prisma.usuario.findUnique({
        where: { email: dto.email },
      });
      if (existente) {
        throw new ConflictException('Ya existe un usuario con ese correo');
      }
    }

    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        ...(dto.nombre !== undefined && { nombre: dto.nombre }),
        ...(dto.email !== undefined && { email: dto.email }),
        ...(dto.password !== undefined && {
          password: await bcrypt.hash(dto.password, 10),
        }),
      },
    });

    return { message: 'Perfil actualizado correctamente' };
  }
}
