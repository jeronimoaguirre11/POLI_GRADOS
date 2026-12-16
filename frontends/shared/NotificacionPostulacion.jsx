import { useEffect, useState } from "react";
import "./notificacion-postulacion.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

export const ETIQUETAS_ESTADO = {
  PENDIENTE: "Pendiente",
  EN_REVISION: "En revisión",
  PRESELECCIONADO: "Preseleccionado",
  RECHAZADO: "Rechazado",
  SELECCIONADO: "Seleccionado",
};

export default function NotificacionPostulacion({ onActualizar, onVer }) {
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    const url = new URL("/postulaciones/notificaciones", API_URL);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    let socket;
    let reintento;
    let espera = 1000;
    let activo = true;

    function conectar() {
      socket = new WebSocket(url);
      socket.onopen = () => {
        espera = 1000;
        if (activo) onActualizar?.();
      };
      socket.onmessage = ({ data }) => {
        if (!activo || typeof data !== "string") return;
        try {
          const evento = JSON.parse(data);
          if (evento?.tipo !== "postulacion.estado" ||
              typeof evento.postulacionId !== "string" ||
              !Object.hasOwn(ETIQUETAS_ESTADO, evento.estado)) return;
          setAviso(evento.estado);
          onActualizar?.();
        } catch {
          // Un mensaje con un formato desconocido no cambia la interfaz.
        }
      };
      socket.onclose = ({ code }) => {
        if (!activo || code === 1008) return;
        reintento = window.setTimeout(conectar, espera);
        espera = Math.min(espera * 2, 30_000);
      };
    }

    conectar();
    return () => {
      activo = false;
      window.clearTimeout(reintento);
      socket.close();
    };
  }, [onActualizar]);

  return (
    <div className="notificacion-postulacion">
      <p role="status" aria-atomic="true">
        {aviso && <>Una de tus postulaciones cambió a <strong>{ETIQUETAS_ESTADO[aviso]}</strong>.</>}
      </p>
      {aviso && (
        <>
          <button type="button" onClick={() => { onVer(); setAviso(null); }}>
            Ver mis postulaciones
          </button>
          <button type="button" aria-label="Cerrar notificación" onClick={() => setAviso(null)}>
            ×
          </button>
        </>
      )}
    </div>
  );
}
