import {
  GraphQLError,
  Kind,
  type FragmentDefinitionNode,
  type SelectionSetNode,
  type ValidationRule,
} from 'graphql';

// En GraphQL el cliente escribe la consulta, asi que alguien podria mandar
// una consulta anidada muchisimos niveles para sobrecargar el servidor.
// Esta regla rechaza la consulta ANTES de ejecutarla si pasa de "maximo"
// niveles. Los campos de introspeccion (__schema, __type...) no cuentan:
// los usa el explorador de GraphQL para leer el esquema.
export function limiteProfundidad(maximo: number): ValidationRule {
  return (contexto) => {
    const fragmentos = new Map<string, FragmentDefinitionNode>();
    for (const definicion of contexto.getDocument().definitions) {
      if (definicion.kind === Kind.FRAGMENT_DEFINITION) {
        fragmentos.set(definicion.name.value, definicion);
      }
    }

    const medir = (
      seleccion: SelectionSetNode | undefined,
      visitados: Set<string>,
    ): number => {
      if (!seleccion) return 0;
      let mayor = 0;
      for (const nodo of seleccion.selections) {
        if (nodo.kind === Kind.FIELD) {
          if (nodo.name.value.startsWith('__')) continue;
          mayor = Math.max(mayor, nodo.selectionSet ? 1 + medir(nodo.selectionSet, visitados) : 1);
        } else if (nodo.kind === Kind.INLINE_FRAGMENT) {
          mayor = Math.max(mayor, medir(nodo.selectionSet, visitados));
        } else if (nodo.kind === Kind.FRAGMENT_SPREAD) {
          const nombre = nodo.name.value;
          // Un fragmento que se usa a si mismo ya lo rechaza GraphQL; aqui
          // solo se evita un ciclo infinito.
          if (visitados.has(nombre)) continue;
          const fragmento = fragmentos.get(nombre);
          if (fragmento) {
            mayor = Math.max(
              mayor,
              medir(fragmento.selectionSet, new Set([...visitados, nombre])),
            );
          }
        }
      }
      return mayor;
    };

    return {
      OperationDefinition(operacion) {
        const profundidad = medir(operacion.selectionSet, new Set());
        if (profundidad > maximo) {
          contexto.reportError(
            new GraphQLError(
              `La consulta es demasiado profunda: tiene ${profundidad} niveles y el maximo es ${maximo}`,
              { nodes: [operacion], extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } },
            ),
          );
        }
      },
    };
  };
}
