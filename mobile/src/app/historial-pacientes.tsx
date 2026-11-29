import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { useRouter } from "expo-router";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
  auth,
  db,
} from "../firebase/firebase";

// =====================================================
// TIPOS
// =====================================================

type Registro = {
  id: string;
  [clave: string]: any;
};

type Paciente = {
  id: string;
  nombre: string;
  ci: string;
  telefono: string;
  correo: string;
};

type Historial = {
  solicitudes: Registro[];
  ordenes: Registro[];
  ventas: Registro[];
  muestras: Registro[];
  resultados: Registro[];
};

type Seccion = keyof Historial;

type ParametroClinico = {
  id: string;
  nombre: string;
  valor: string;
  unidad: string;
  referencia: string;
  observacion: string;
};

const secciones: Seccion[] = [
  "solicitudes",
  "ordenes",
  "ventas",
  "muestras",
  "resultados",
];

// =====================================================
// COLORES
// =====================================================

const COLOR = {
  azul: "#2563EB",
  oscuro: "#19385F",
  fondo: "#F1F5F9",
  blanco: "#FFFFFF",
  borde: "#D8E4F1",
  gris: "#64748B",
  verde: "#15803D",
  rojo: "#B91C1C",
};

// =====================================================
// HISTORIAL VACÍO
// =====================================================

function historialVacio(): Historial {
  return {
    solicitudes: [],
    ordenes: [],
    ventas: [],
    muestras: [],
    resultados: [],
  };
}

// =====================================================
// UTILIDADES
// =====================================================

function cadena(valor: unknown): string {
  if (
    valor === null ||
    valor === undefined
  ) {
    return "";
  }

  if (typeof valor === "object") {
    return "";
  }

  return String(valor).trim();
}

function dato(...valores: unknown[]): string {
  for (const valor of valores) {
    const resultado = cadena(valor);

    if (resultado !== "") {
      return resultado;
    }
  }

  return "";
}

function mostrar(valor: unknown): string {
  return cadena(valor) || "-";
}

function normalizar(valor: unknown): string {
  return cadena(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escaparHTML(valor: unknown): string {
  return String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlValor(valor: unknown): string {
  return escaparHTML(mostrar(valor));
}

function numero(valor: unknown): number {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : 0;
  }

  const contenido = cadena(valor)
    .replace(/[^\d,.-]/g, "");

  if (!contenido) {
    return 0;
  }

  let normalizado = contenido;

  if (
    contenido.includes(",") &&
    contenido.includes(".")
  ) {
    normalizado =
      contenido.lastIndexOf(",") >
      contenido.lastIndexOf(".")
        ? contenido
            .replace(/\./g, "")
            .replace(",", ".")
        : contenido.replace(/,/g, "");
  } else {
    normalizado = contenido.replace(",", ".");
  }

  const resultado = Number(normalizado);

  return Number.isFinite(resultado)
    ? resultado
    : 0;
}

function moneda(valor: unknown): string {
  return (
    "Bs " +
    numero(valor)
      .toFixed(2)
      .replace(".", ",")
  );
}

// =====================================================
// FECHAS
// =====================================================

function convertirFecha(valor: any): Date | null {
  if (!valor) {
    return null;
  }

  try {
    if (valor instanceof Date) {
      return Number.isNaN(valor.getTime())
        ? null
        : valor;
    }

    if (
      typeof valor === "object" &&
      typeof valor.toDate === "function"
    ) {
      return valor.toDate();
    }

    if (
      typeof valor === "object" &&
      typeof valor.seconds === "number"
    ) {
      return new Date(valor.seconds * 1000);
    }

    if (typeof valor === "string") {
      const boliviana = valor.match(
        /^(\d{1,2})\/(\d{1,2})\/(\d{4})/
      );

      if (boliviana) {
        return new Date(
          Number(boliviana[3]),
          Number(boliviana[2]) - 1,
          Number(boliviana[1])
        );
      }
    }

    const resultado = new Date(valor);

    return Number.isNaN(resultado.getTime())
      ? null
      : resultado;
  } catch {
    return null;
  }
}

function fecha(valor: unknown): string {
  if (!valor) {
    return "Sin fecha";
  }

  if (
    typeof valor === "string" &&
    /^\d{1,2}\/\d{1,2}\/\d{4}/.test(valor)
  ) {
    return valor;
  }

  const resultado = convertirFecha(valor);

  return resultado
    ? resultado.toLocaleString("es-BO")
    : mostrar(valor);
}

function fechaRegistro(registro: Registro): string {
  return fecha(
    registro.fechaRegistro ??
      registro.fechaCreacion ??
      registro.fechaSolicitud ??
      registro.fechaVenta ??
      registro.fechaToma ??
      registro.createdAt ??
      registro.fecha
  );
}

function fechaValidacion(registro: Registro): string {
  return fecha(
    registro.fechaValidacion ??
      registro.validadoEn ??
      registro.fechaValidado
  );
}

function ordenarRegistros(
  registros: Registro[]
): Registro[] {
  return [...registros].sort((a, b) => {
    const fechaA = convertirFecha(
      a.fechaRegistro ??
        a.fechaCreacion ??
        a.fechaVenta ??
        a.fechaSolicitud ??
        a.fechaToma ??
        a.createdAt ??
        a.fecha
    );

    const fechaB = convertirFecha(
      b.fechaRegistro ??
        b.fechaCreacion ??
        b.fechaVenta ??
        b.fechaSolicitud ??
        b.fechaToma ??
        b.createdAt ??
        b.fecha
    );

    return (
      (fechaB?.getTime() || 0) -
      (fechaA?.getTime() || 0)
    );
  });
}

// =====================================================
// PACIENTES
// =====================================================

function nombrePaciente(
  registro: Registro
): string {
  const completo = dato(
    registro.nombreCompleto,
    registro.nombrePaciente
  );

  if (completo) {
    return completo;
  }

  const nombres = dato(
    registro.nombres,
    registro.nombre
  );

  const apellidos = dato(
    registro.apellidos,
    registro.apellido
  );

  return (
    `${nombres} ${apellidos}`.trim() ||
    "Paciente sin nombre"
  );
}

function convertirPaciente(
  registro: Registro
): Paciente {
  return {
    id: registro.id,

    nombre: nombrePaciente(registro),

    ci: dato(
      registro.ci,
      registro.carnetIdentidad,
      registro.numeroDocumento
    ),

    telefono: dato(
      registro.telefono,
      registro.celular,
      registro.numeroTelefono
    ),

    correo: dato(
      registro.correo,
      registro.email,
      registro.correoElectronico
    ),
  };
}

function pertenecePaciente(
  registro: Registro,
  pacienteId: string
): boolean {
  const identificadores = [
    registro.pacienteId,
    registro.idPaciente,
    registro.paciente?.id,
  ];

  return identificadores.some(
    (valor) => cadena(valor) === pacienteId
  );
}

// =====================================================
// ANÁLISIS
// =====================================================

function nombreAnalisis(
  registro: any
): string {
  return dato(
    registro?.analisisNombre,
    registro?.nombreAnalisis,
    registro?.nombre,
    registro?.tipoAnalisis,
    registro?.analisis?.nombre,
    "Análisis clínico"
  );
}

function obtenerItems(
  registro: Registro
): Registro[] {
  const opciones = [
    registro.analisis,
    registro.analisisSolicitados,
    registro.analisisIncluidos,
    registro.detalles,
    registro.detalleVenta,
    registro.items,
    registro.analisisVendidos,
  ];

  const lista = opciones.find(
    (elemento) =>
      Array.isArray(elemento) &&
      elemento.length > 0
  );

  if (!Array.isArray(lista)) {
    return [];
  }

  return lista.map(
    (elemento: any, indice: number) => {
      if (typeof elemento === "string") {
        return {
          id: String(indice),
          nombre: elemento,
          cantidad: 1,
        };
      }

      return {
        ...(elemento || {}),
        id: cadena(elemento?.id) || String(indice),
      };
    }
  );
}

function obtenerTotal(
  registro: Registro
): number {
  return numero(
    registro.total ??
      registro.montoTotal ??
      registro.importeTotal ??
      0
  );
}

function filaVenta(
  registro: Registro
): unknown[] {
  const cantidad =
    numero(registro.cantidad) || 1;

  const precio = numero(
    registro.precioUnitario ??
      registro.precio
  );

  const subtotal = numero(
    registro.subtotal ??
      cantidad * precio
  );

  return [
    nombreAnalisis(registro),
    cantidad,
    moneda(precio),
    moneda(subtotal),
  ];
}

// =====================================================
// RANGOS DE REFERENCIA
// =====================================================

function construirReferencia(
  referencia: any
): string {
  if (
    referencia === null ||
    referencia === undefined
  ) {
    return "";
  }

  if (
    typeof referencia === "string" ||
    typeof referencia === "number"
  ) {
    return cadena(referencia);
  }

  if (typeof referencia !== "object") {
    return "";
  }

  const textoReferencia = dato(
    referencia.textoReferencia,
    referencia.texto,
    referencia.valorReferencia,
    referencia.descripcion
  );

  if (textoReferencia) {
    return textoReferencia;
  }

  const minimo = dato(
    referencia.minimo,
    referencia.min,
    referencia.valorMinimo
  );

  const maximo = dato(
    referencia.maximo,
    referencia.max,
    referencia.valorMaximo
  );

  if (minimo && maximo) {
    return `${minimo} - ${maximo}`;
  }

  if (minimo) {
    return `Desde ${minimo}`;
  }

  if (maximo) {
    return `Hasta ${maximo}`;
  }

  return "";
}

function obtenerReferencia(
  parametro: any
): string {
  if (!parametro) {
    return "";
  }

  const opciones = [
    parametro.rangoReferencia,
    parametro.valoresReferencia,
    parametro.valorReferencia,
    parametro.referencia,
    parametro.rango,
    parametro.rangoNormal,
    parametro.referenceRange,
  ];

  for (const opcion of opciones) {
    const resultado = construirReferencia(opcion);

    if (resultado) {
      return resultado;
    }
  }

  const minimo = dato(
    parametro.minimo,
    parametro.min,
    parametro.valorMinimo
  );

  const maximo = dato(
    parametro.maximo,
    parametro.max,
    parametro.valorMaximo
  );

  if (minimo && maximo) {
    return `${minimo} - ${maximo}`;
  }

  return "";
}

// =====================================================
// UNIDAD DEL PARÁMETRO
// =====================================================

function obtenerUnidad(
  parametro: any
): string {
  return dato(
    parametro?.unidad,
    parametro?.unidadMedida,
    parametro?.simboloUnidad,
    parametro?.unidadResultado
  );
}

// =====================================================
// NOMBRE DEL PARÁMETRO
// =====================================================

function nombreParametro(
  parametro: any
): string {
  return dato(
    parametro?.nombre,
    parametro?.nombreParametro,
    parametro?.parametroNombre,
    parametro?.parametro,
    parametro?.descripcion,
    parametro?.parametroId,
    "Parámetro"
  );
}

// =====================================================
// VALOR DEL PARÁMETRO
// =====================================================

function valorParametro(
  parametro: any
): string {
  return dato(
    parametro?.valorRegistrado,
    parametro?.valorResultado,
    parametro?.resultado,
    parametro?.valor,
    parametro?.valorObtenido,
    parametro?.resultadoFinal,
    "Sin resultado registrado"
  );
}

// =====================================================
// OBSERVACIONES
// =====================================================

function observacionParametro(
  parametro: any
): string {
  return dato(
    parametro?.observacion,
    parametro?.observaciones,
    parametro?.nota
  );
}

// =====================================================
// EXTRAER PARÁMETROS DE FIRESTORE
// =====================================================

function extraerParametros(
  registro: any
): Registro[] {
  if (!registro) {
    return [];
  }

  const opciones = [
    registro.parametros,
    registro.valores,
    registro.resultadosParametros,
    registro.detalleResultados,
    registro.valoresParametros,
  ];

  for (const opcion of opciones) {
    if (
      Array.isArray(opcion) &&
      opcion.length > 0
    ) {
      return opcion.map(
        (elemento: any, indice: number) => {
          if (
            elemento &&
            typeof elemento === "object"
          ) {
            return {
              ...elemento,
              id:
                cadena(elemento.id) ||
                cadena(elemento.parametroId) ||
                String(indice),
            };
          }

          return {
            id: String(indice),
            nombre: `Parámetro ${indice + 1}`,
            valor: elemento,
          };
        }
      );
    }

    if (
      opcion &&
      typeof opcion === "object" &&
      !Array.isArray(opcion)
    ) {
      return Object.entries(opcion).map(
        ([clave, valor]) => {
          if (
            valor &&
            typeof valor === "object" &&
            !Array.isArray(valor)
          ) {
            return {
              ...(valor as object),
              id: clave,
              nombre: dato(
                (valor as any).nombre,
                clave
              ),
            };
          }

          return {
            id: clave,
            nombre: clave,
            valor,
          };
        }
      );
    }
  }

  return [];
}

// =====================================================
// UNIFICAR PARÁMETROS Y REFERENCIAS
// =====================================================

function combinarParametros(
  configurados: Registro[],
  registrados: Registro[]
): ParametroClinico[] {
  const resultado: ParametroClinico[] = [];

  const usados = new Set<number>();

  const encontrarRegistrado = (
    configurado: Registro
  ): {
    parametro: Registro;
    indice: number;
  } | null => {
    const idConfigurado = normalizar(
      dato(
        configurado.parametroId,
        configurado.id
      )
    );

    const nombreConfigurado = normalizar(
      nombreParametro(configurado)
    );

    for (
      let indice = 0;
      indice < registrados.length;
      indice++
    ) {
      if (usados.has(indice)) {
        continue;
      }

      const registrado = registrados[indice];

      const idRegistrado = normalizar(
        dato(
          registrado.parametroId,
          registrado.id
        )
      );

      const nombreRegistrado = normalizar(
        nombreParametro(registrado)
      );

      const coincideId =
        idConfigurado !== "" &&
        idRegistrado !== "" &&
        idConfigurado === idRegistrado;

      const coincideNombre =
        nombreConfigurado !== "" &&
        nombreRegistrado !== "" &&
        nombreConfigurado === nombreRegistrado;

      if (coincideId || coincideNombre) {
        return {
          parametro: registrado,
          indice,
        };
      }
    }

    return null;
  };

  // Primero, los parámetros definidos en el análisis.
  // Así se conserva el rango de referencia original.

  configurados.forEach(
    (configurado, indice) => {
      const coincidencia = encontrarRegistrado(
        configurado
      );

      const registrado =
        coincidencia?.parametro;

      if (coincidencia) {
        usados.add(coincidencia.indice);
      }

      const referencia =
        obtenerReferencia(configurado) ||
        obtenerReferencia(registrado);

      resultado.push({
        id: dato(
          configurado.parametroId,
          configurado.id,
          String(indice)
        ),

        nombre: nombreParametro(configurado),

        valor: registrado
          ? valorParametro(registrado)
          : valorParametro(configurado),

        unidad: dato(
          obtenerUnidad(configurado),
          obtenerUnidad(registrado)
        ),

        referencia,

        observacion: dato(
          observacionParametro(registrado),
          observacionParametro(configurado)
        ),
      });
    }
  );

  // Agregar resultados que no aparezcan
  // en la configuración del análisis.

  registrados.forEach(
    (registrado, indice) => {
      if (usados.has(indice)) {
        return;
      }

      resultado.push({
        id: dato(
          registrado.parametroId,
          registrado.id,
          String(indice)
        ),

        nombre: nombreParametro(registrado),

        valor: valorParametro(registrado),

        unidad: obtenerUnidad(registrado),

        referencia: obtenerReferencia(registrado),

        observacion:
          observacionParametro(registrado),
      });
    }
  );

  return resultado;
}

// =====================================================
// OBTENER IDENTIFICADOR DEL ANÁLISIS
// =====================================================

function obtenerAnalisisId(
  resultado: Registro
): string {
  return dato(
    resultado.analisisId,
    resultado.idAnalisis,
    resultado.analisis?.id,
    resultado.analisis?.analisisId
  );
}

// =====================================================
// CARGAR CONFIGURACIÓN DE PARÁMETROS
// =====================================================

async function obtenerParametrosConfigurados(
  analisisId: string
): Promise<Registro[]> {
  if (!analisisId) {
    return [];
  }

  const configurados: Registro[] = [];

  try {
    const documento = await getDoc(
      doc(db, "analisis", analisisId)
    );

    if (documento.exists()) {
      configurados.push(
        ...extraerParametros(documento.data())
      );
    }
  } catch (error) {
    console.warn(
      "No se pudo consultar la configuración del análisis:",
      error
    );
  }

  // Algunos análisis guardan parámetros
  // en una subcolección independiente.

  if (configurados.length === 0) {
    try {
      const parametrosSnapshot = await getDocs(
        collection(
          db,
          "analisis",
          analisisId,
          "parametros"
        )
      );

      parametrosSnapshot.docs.forEach(
        (documento) => {
          configurados.push({
            ...documento.data(),
            id: documento.id,
          });
        }
      );
    } catch (error) {
      console.warn(
        "No se pudieron consultar los parámetros del análisis:",
        error
      );
    }
  }

  return configurados;
}

// =====================================================
// CARGAR VALORES REGISTRADOS
// =====================================================

async function obtenerValoresRegistrados(
  resultado: Registro
): Promise<Registro[]> {
  const valoresLocales = extraerParametros(
    resultado
  );

  if (valoresLocales.length > 0) {
    return valoresLocales;
  }

  try {
    const snapshot = await getDocs(
      collection(
        db,
        "resultados",
        resultado.id,
        "valores"
      )
    );

    return snapshot.docs.map(
      (documento) => ({
        ...documento.data(),
        id: documento.id,
      })
    );
  } catch (error) {
    console.warn(
      "No se pudieron consultar los valores del resultado:",
      error
    );

    return [];
  }
}

// =====================================================
// CARGAR PARÁMETROS COMPLETOS
// =====================================================

async function completarResultado(
  resultado: Registro
): Promise<Registro> {
  const analisisId = obtenerAnalisisId(
    resultado
  );

  const [
    configurados,
    registrados,
  ] = await Promise.all([
    obtenerParametrosConfigurados(analisisId),
    obtenerValoresRegistrados(resultado),
  ]);

  let parametrosCompletos = combinarParametros(
    configurados,
    registrados
  );

  // Si no existen parámetros independientes,
  // utilizar el resultado general registrado.

  if (parametrosCompletos.length === 0) {
    const valorGeneral = dato(
      resultado.valorResultado,
      resultado.valorRegistrado,
      resultado.resultadoFinal,
      typeof resultado.resultado === "object"
        ? ""
        : resultado.resultado,
      resultado.valor
    );

    if (valorGeneral) {
      parametrosCompletos = [
        {
          id: resultado.id,
          nombre: nombreAnalisis(resultado),
          valor: valorGeneral,
          unidad: obtenerUnidad(resultado),
          referencia: obtenerReferencia(resultado),
          observacion:
            observacionParametro(resultado),
        },
      ];
    }
  }

  return {
    ...resultado,
    parametrosCompletos,
  };
}

// =====================================================
// OBTENER PARÁMETROS PARA MOSTRAR
// =====================================================

function parametrosResultado(
  resultado: Registro
): ParametroClinico[] {
  if (
    Array.isArray(resultado.parametrosCompletos)
  ) {
    return resultado.parametrosCompletos;
  }

  return combinarParametros(
    [],
    extraerParametros(resultado)
  );
}

// =====================================================
// FILA DE RESULTADO CLÍNICO
// =====================================================

function filaParametro(
  parametro: ParametroClinico
): unknown[] {
  return [
    parametro.nombre,
    parametro.valor || "Sin resultado registrado",
    parametro.unidad || "-",
    parametro.referencia || "-",
    parametro.observacion || "-",
  ];
}

// =====================================================
// FIRESTORE
// =====================================================

async function consultarColeccion(
  nombre: string,
  laboratorioId: string
): Promise<Registro[]> {
  const snapshot = await getDocs(
    query(
      collection(db, nombre),
      where(
        "laboratorioId",
        "==",
        laboratorioId
      )
    )
  );

  return snapshot.docs.map(
    (documento) => ({
      ...documento.data(),
      id: documento.id,
    })
  );
}

// =====================================================
// CARGAR HISTORIAL COMPLETO
// =====================================================

async function cargarHistorial(
  laboratorioId: string
): Promise<Historial> {
  const [
    solicitudes,
    ordenes,
    ventas,
    muestras,
    resultados,
  ] = await Promise.all([
    consultarColeccion(
      "solicitudes",
      laboratorioId
    ),

    consultarColeccion(
      "ordenes",
      laboratorioId
    ),

    consultarColeccion(
      "ventas",
      laboratorioId
    ),

    consultarColeccion(
      "muestras",
      laboratorioId
    ),

    consultarColeccion(
      "resultados",
      laboratorioId
    ),
  ]);

  const resultadosCompletos = await Promise.all(
    resultados.map(completarResultado)
  );

  return {
    solicitudes: ordenarRegistros(solicitudes),
    ordenes: ordenarRegistros(ordenes),
    ventas: ordenarRegistros(ventas),
    muestras: ordenarRegistros(muestras),
    resultados: ordenarRegistros(
      resultadosCompletos
    ),
  };
}

// =====================================================
// ERRORES
// =====================================================

function mensajeError(
  error: unknown
): string {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "permission-denied"
  ) {
    return (
      "Firestore rechazó la consulta. " +
      "Verifica los permisos de lectura del recepcionista."
    );
  }

  return error instanceof Error
    ? error.message
    : "No se pudieron consultar los datos.";
}

function mostrarError(
  titulo: string,
  mensaje: string
): void {
  if (
    Platform.OS === "web" &&
    typeof window !== "undefined"
  ) {
    window.alert(
      `${titulo}\n\n${mensaje}`
    );
  } else {
    Alert.alert(titulo, mensaje);
  }
}

// =====================================================
// COMPONENTE BOTÓN
// =====================================================

function Boton({
  titulo,
  onPress,
  secundario = false,
  disabled = false,
}: {
  titulo: string;
  onPress: () => void;
  secundario?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.boton,
        secundario &&
          styles.botonSecundario,
        disabled &&
          styles.botonDeshabilitado,
      ]}
    >
      <Text
        style={[
          styles.botonTexto,
          secundario &&
            styles.botonTextoSecundario,
        ]}
      >
        {titulo}
      </Text>
    </Pressable>
  );
}

// =====================================================
// COMPONENTE DATO
// =====================================================

function Dato({
  etiqueta,
  valor,
}: {
  etiqueta: string;
  valor: unknown;
}) {
  return (
    <Text style={styles.dato}>
      <Text style={styles.datoEtiqueta}>
        {etiqueta}:{" "}
      </Text>

      {mostrar(valor)}
    </Text>
  );
}

// =====================================================
// TABLA
// =====================================================

function Tabla({
  columnas,
  filas,
}: {
  columnas: string[];
  filas: unknown[][];
}) {
  const ancho = Math.max(
    520,
    columnas.length * 155
  );

  return (
    <ScrollView
      horizontal
      style={styles.tablaScroll}
      nestedScrollEnabled
    >
      <View
        style={{
          minWidth: ancho,
        }}
      >
        <View style={styles.tablaEncabezado}>
          {columnas.map(
            (columna, indice) => (
              <Text
                key={indice}
                style={styles.tablaTitulo}
              >
                {columna}
              </Text>
            )
          )}
        </View>

        {filas.length === 0 ? (
          <Text style={styles.sinDatos}>
            Sin registros
          </Text>
        ) : (
          filas.map((fila, indice) => (
            <View
              key={indice}
              style={styles.tablaFila}
            >
              {columnas.map(
                (_, posicion) => (
                  <Text
                    key={posicion}
                    style={styles.tablaCelda}
                  >
                    {mostrar(
                      fila[posicion]
                    )}
                  </Text>
                )
              )}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

// =====================================================
// TARJETA DE REGISTRO
// =====================================================

function TarjetaRegistro({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.tarjetaRegistro}>
      <Text style={styles.nombreRegistro}>
        {titulo}
      </Text>

      {children}
    </View>
  );
}

// =====================================================
// SECCIÓN DEL HISTORIAL
// =====================================================

function SeccionHistorial({
  titulo,
  tipo,
  registros,
}: {
  titulo: string;
  tipo: Seccion;
  registros: Registro[];
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitulo}>
        {titulo}
      </Text>

      {registros.length === 0 ? (
        <Text style={styles.sinDatos}>
          No existen registros para este paciente.
        </Text>
      ) : (
        registros.map((registro) => {
          const items = obtenerItems(
            registro
          );

          // ============================================
          // SOLICITUDES
          // ============================================

          if (tipo === "solicitudes") {
            return (
              <TarjetaRegistro
                key={registro.id}
                titulo="Solicitud de análisis"
              >
                <Dato
                  etiqueta="Fecha de solicitud"
                  valor={fechaRegistro(
                    registro
                  )}
                />

                <Dato
                  etiqueta="Estado"
                  valor={registro.estado}
                />

                <Dato
                  etiqueta="Código"
                  valor={dato(
                    registro.codigo,
                    registro.solicitudId,
                    registro.id
                  )}
                />

                <Dato
                  etiqueta="Total"
                  valor={moneda(
                    obtenerTotal(registro)
                  )}
                />

                <Text style={styles.subtituloRegistro}>
                  Análisis solicitados
                </Text>

                <Tabla
                  columnas={[
                    "Análisis",
                    "Cantidad",
                  ]}
                  filas={items.map(
                    (item) => [
                      nombreAnalisis(item),
                      item.cantidad ?? 1,
                    ]
                  )}
                />
              </TarjetaRegistro>
            );
          }

          // ============================================
          // ÓRDENES
          // ============================================

          if (tipo === "ordenes") {
            return (
              <TarjetaRegistro
                key={registro.id}
                titulo="Orden de análisis"
              >
                <Dato
                  etiqueta="Fecha"
                  valor={fechaRegistro(
                    registro
                  )}
                />

                <Dato
                  etiqueta="Estado"
                  valor={registro.estado}
                />

                <Dato
                  etiqueta="Código"
                  valor={dato(
                    registro.codigoOrden,
                    registro.numeroOrden,
                    registro.id
                  )}
                />

                <Dato
                  etiqueta="Total"
                  valor={moneda(
                    obtenerTotal(registro)
                  )}
                />

                <Text style={styles.subtituloRegistro}>
                  Análisis incluidos
                </Text>

                <Tabla
                  columnas={[
                    "Análisis",
                    "Cantidad",
                  ]}
                  filas={items.map(
                    (item) => [
                      nombreAnalisis(item),
                      item.cantidad ?? 1,
                    ]
                  )}
                />
              </TarjetaRegistro>
            );
          }

          // ============================================
          // VENTAS
          // ============================================

          if (tipo === "ventas") {
            return (
              <TarjetaRegistro
                key={registro.id}
                titulo="Venta registrada"
              >
                <Dato
                  etiqueta="Fecha de venta"
                  valor={fechaRegistro(
                    registro
                  )}
                />

                <Dato
                  etiqueta="Estado"
                  valor={dato(
                    registro.estadoPago,
                    registro.estado
                  )}
                />

                <Dato
                  etiqueta="Método de pago"
                  valor={dato(
                    registro.metodoPago,
                    registro.formaPago,
                    registro.tipoPago
                  )}
                />

                <Dato
                  etiqueta="Total"
                  valor={moneda(
                    obtenerTotal(registro)
                  )}
                />

                <Text style={styles.subtituloRegistro}>
                  Detalle de análisis
                </Text>

                <Tabla
                  columnas={[
                    "Análisis",
                    "Cantidad",
                    "Precio",
                    "Subtotal",
                  ]}
                  filas={items.map(
                    filaVenta
                  )}
                />
              </TarjetaRegistro>
            );
          }

          // ============================================
          // MUESTRAS
          // FECHA DE RECEPCIÓN ELIMINADA
          // ============================================

          if (tipo === "muestras") {
            return (
              <TarjetaRegistro
                key={registro.id}
                titulo={dato(
                  registro.tipoMuestra,
                  registro.tipo,
                  registro.nombre,
                  "Muestra clínica"
                )}
              >
                <Dato
                  etiqueta="Número de muestra"
                  valor={dato(
                    registro.numeroMuestra,
                    registro.codigoMuestra,
                    registro.id
                  )}
                />

                <Dato
                  etiqueta="Fecha de toma"
                  valor={fecha(
                    registro.fechaToma
                  )}
                />

                <Dato
                  etiqueta="Estado"
                  valor={registro.estado}
                />

                <Dato
                  etiqueta="Análisis relacionado"
                  valor={dato(
                    registro.analisisNombre,
                    registro.nombreAnalisis,
                    registro.analisis?.nombre
                  )}
                />
              </TarjetaRegistro>
            );
          }

          // ============================================
          // RESULTADOS CLÍNICOS
          // RANGOS DE REFERENCIA CORREGIDOS
          // ============================================

          const listaParametros =
            parametrosResultado(registro);

          return (
            <TarjetaRegistro
              key={registro.id}
              titulo={nombreAnalisis(
                registro
              )}
            >
              <View style={styles.estado}>
                <Text style={styles.estadoTexto}>
                  {dato(
                    registro.estado,
                    registro.estadoResultado,
                    "Registrado"
                  )}
                </Text>
              </View>

              <Dato
                etiqueta="Fecha de registro"
                valor={fechaRegistro(
                  registro
                )}
              />

              <Dato
                etiqueta="Fecha de validación"
                valor={fechaValidacion(
                  registro
                )}
              />

              <Dato
                etiqueta="Estado"
                valor={dato(
                  registro.estado,
                  registro.estadoResultado
                )}
              />

              <Text style={styles.subtituloRegistro}>
                Parámetros y resultados
              </Text>

              <Tabla
                columnas={[
                  "Parámetro",
                  "Resultado",
                  "Unidad",
                  "Rango de referencia",
                  "Observación",
                ]}
                filas={listaParametros.map(
                  filaParametro
                )}
              />

              <View style={styles.observaciones}>
                <Dato
                  etiqueta="Observaciones generales"
                  valor={dato(
                    registro.observaciones,
                    registro.observacion
                  )}
                />
              </View>

              <View style={styles.separador} />

              <Dato
                etiqueta="Validado por"
                valor={dato(
                  registro.validadoPorNombre,
                  registro.nombreValidador,
                  registro.bioquimicoNombre
                )}
              />

              <Dato
                etiqueta="Fecha de validación"
                valor={fechaValidacion(
                  registro
                )}
              />
            </TarjetaRegistro>
          );
        })
      )}
    </View>
  );
}

// =====================================================
// GENERADOR DE TABLAS HTML
// =====================================================

function crearTablaHTML(
  columnas: string[],
  filas: unknown[][]
): string {
  const encabezado = columnas
    .map(
      (columna) => `
        <th>
          ${htmlValor(columna)}
        </th>
      `
    )
    .join("");

  const contenido =
    filas.length > 0
      ? filas
          .map(
            (fila) => `
              <tr>
                ${fila
                  .map(
                    (valor) => `
                      <td>
                        ${htmlValor(valor)}
                      </td>
                    `
                  )
                  .join("")}
              </tr>
            `
          )
          .join("")
      : `
        <tr>
          <td colspan="${columnas.length}">
            Sin registros
          </td>
        </tr>
      `;

  return `
    <table class="tabla">
      <thead>
        <tr>
          ${encabezado}
        </tr>
      </thead>

      <tbody>
        ${contenido}
      </tbody>
    </table>
  `;
}

// =====================================================
// TÍTULO DE SECCIÓN PDF
// =====================================================

function tituloPDF(
  titulo: string
): string {
  return `
    <div class="titulo-seccion">
      ${htmlValor(titulo)}
    </div>
  `;
}

// =====================================================
// DETALLES DEL PDF
// =====================================================

function detallePDF(
  tipo: Seccion,
  registro: Registro
): string {
  const items = obtenerItems(
    registro
  );

  // ============================================
  // SOLICITUDES
  // ============================================

  if (tipo === "solicitudes") {
    return `
      <div class="detalle">
        <h3>Solicitud de análisis</h3>

        <p>
          <strong>Fecha:</strong>
          ${htmlValor(
            fechaRegistro(registro)
          )}
        </p>

        <p>
          <strong>Estado:</strong>
          ${htmlValor(registro.estado)}
        </p>

        <p>
          <strong>Código:</strong>
          ${htmlValor(
            dato(
              registro.codigo,
              registro.solicitudId,
              registro.id
            )
          )}
        </p>

        <p>
          <strong>Total:</strong>
          ${moneda(
            obtenerTotal(registro)
          )}
        </p>

        ${crearTablaHTML(
          [
            "Análisis solicitado",
            "Cantidad",
          ],
          items.map((item) => [
            nombreAnalisis(item),
            item.cantidad ?? 1,
          ])
        )}
      </div>
    `;
  }

  // ============================================
  // ÓRDENES
  // ============================================

  if (tipo === "ordenes") {
    return `
      <div class="detalle">
        <h3>Orden de análisis</h3>

        <p>
          <strong>Fecha:</strong>
          ${htmlValor(
            fechaRegistro(registro)
          )}
        </p>

        <p>
          <strong>Estado:</strong>
          ${htmlValor(registro.estado)}
        </p>

        <p>
          <strong>Código:</strong>
          ${htmlValor(
            dato(
              registro.codigoOrden,
              registro.numeroOrden,
              registro.id
            )
          )}
        </p>

        <p>
          <strong>Total:</strong>
          ${moneda(
            obtenerTotal(registro)
          )}
        </p>

        ${crearTablaHTML(
          [
            "Análisis incluido",
            "Cantidad",
          ],
          items.map((item) => [
            nombreAnalisis(item),
            item.cantidad ?? 1,
          ])
        )}
      </div>
    `;
  }

  // ============================================
  // VENTAS
  // ============================================

  if (tipo === "ventas") {
    return `
      <div class="detalle">
        <h3>Venta registrada</h3>

        <p>
          <strong>Fecha:</strong>
          ${htmlValor(
            fechaRegistro(registro)
          )}
        </p>

        <p>
          <strong>Estado:</strong>
          ${htmlValor(
            dato(
              registro.estadoPago,
              registro.estado
            )
          )}
        </p>

        <p>
          <strong>Método de pago:</strong>
          ${htmlValor(
            dato(
              registro.metodoPago,
              registro.formaPago,
              registro.tipoPago
            )
          )}
        </p>

        <p>
          <strong>Total:</strong>
          ${moneda(
            obtenerTotal(registro)
          )}
        </p>

        ${crearTablaHTML(
          [
            "Análisis",
            "Cantidad",
            "Precio",
            "Subtotal",
          ],
          items.map(filaVenta)
        )}
      </div>
    `;
  }

  // ============================================
  // MUESTRAS
  // FECHA DE RECEPCIÓN ELIMINADA DEL PDF
  // ============================================

  if (tipo === "muestras") {
    return `
      <div class="detalle">
        <h3>
          ${htmlValor(
            dato(
              registro.tipoMuestra,
              registro.tipo,
              registro.nombre,
              "Muestra clínica"
            )
          )}
        </h3>

        <p>
          <strong>Número de muestra:</strong>
          ${htmlValor(
            dato(
              registro.numeroMuestra,
              registro.codigoMuestra,
              registro.id
            )
          )}
        </p>

        <p>
          <strong>Fecha de toma:</strong>
          ${htmlValor(
            fecha(
              registro.fechaToma
            )
          )}
        </p>

        <p>
          <strong>Estado:</strong>
          ${htmlValor(registro.estado)}
        </p>

        <p>
          <strong>Análisis relacionado:</strong>
          ${htmlValor(
            dato(
              registro.analisisNombre,
              registro.nombreAnalisis,
              registro.analisis?.nombre
            )
          )}
        </p>
      </div>
    `;
  }

  // ============================================
  // RESULTADOS CLÍNICOS
  // RANGOS DE REFERENCIA EN PDF
  // ============================================

  const listaParametros =
    parametrosResultado(registro);

  const tablaDatos = crearTablaHTML(
    [
      "Fecha de registro",
      "Fecha de validación",
      "Estado",
    ],
    [
      [
        fechaRegistro(registro),
        fechaValidacion(registro),
        dato(
          registro.estado,
          registro.estadoResultado
        ),
      ],
    ]
  );

  const tablaResultados = crearTablaHTML(
    [
      "Parámetro",
      "Resultado",
      "Unidad",
      "Rango de referencia",
      "Observación",
    ],
    listaParametros.map(
      filaParametro
    )
  );

  return `
    <div class="detalle resultado-clinico">
      <h3>
        ${htmlValor(
          nombreAnalisis(registro)
        ).toUpperCase()}
      </h3>

      ${tablaDatos}

      <h4>
        Parámetros y resultados
      </h4>

      ${tablaResultados}

      <p>
        <strong>Observaciones generales:</strong>
        ${htmlValor(
          dato(
            registro.observaciones,
            registro.observacion
          )
        )}
      </p>

      <p>
        <strong>Validado por:</strong>
        ${htmlValor(
          dato(
            registro.validadoPorNombre,
            registro.nombreValidador,
            registro.bioquimicoNombre
          )
        )}
      </p>

      <p>
        <strong>Fecha de validación:</strong>
        ${htmlValor(
          fechaValidacion(registro)
        )}
      </p>
    </div>
  `;
}

// =====================================================
// CONSTRUIR PDF COMPLETO
// =====================================================

function construirPDFHistorial(
  paciente: Paciente,
  historial: Historial
): string {
  const nombres: Record<
    Seccion,
    string
  > = {
    solicitudes: "SOLICITUDES DE ANÁLISIS",
    ordenes: "ÓRDENES DE ANÁLISIS",
    ventas: "VENTAS",
    muestras: "MUESTRAS",
    resultados: "RESULTADOS CLÍNICOS",
  };

  const contenido = secciones
    .map((tipo) => {
      const registros =
        historial[tipo];

      const detalles =
        registros.length > 0
          ? registros
              .map((registro) =>
                detallePDF(
                  tipo,
                  registro
                )
              )
              .join("")
          : `
            <p class="sin-registros">
              Sin registros
            </p>
          `;

      return `
        ${tituloPDF(nombres[tipo])}

        ${detalles}
      `;
    })
    .join("");

  const resumen = crearTablaHTML(
    [
      "Solicitudes",
      "Órdenes",
      "Ventas",
      "Muestras",
      "Resultados",
    ],
    [
      [
        historial.solicitudes.length,
        historial.ordenes.length,
        historial.ventas.length,
        historial.muestras.length,
        historial.resultados.length,
      ],
    ]
  );

  return `
<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="UTF-8">

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1"
  >

  <title>
    Historial completo del paciente
  </title>

  <style>
    @page {
      size: A4;
      margin: 15mm 14mm 18mm;
    }

    * {
      box-sizing: border-box;
    }

    html,
    body {
      margin: 0;
      padding: 0;
    }

    body {
      background: #FFFFFF;
      color: #19385F;
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10px;

      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .cabecera {
      background: #19385F;
      color: #FFFFFF;

      padding: 22px 20px;
      margin-bottom: 20px;
    }

    .cabecera h1 {
      margin: 0 0 10px;

      font-size: 19px;
      font-weight: bold;
    }

    .cabecera p {
      margin: 0;
      font-size: 10px;
      font-weight: bold;
    }

    .titulo-seccion {
      background: #EEF3FF;
      border-left: 9px solid #19385F;

      color: #19385F;
      padding: 11px 12px;

      margin-top: 25px;
      margin-bottom: 13px;

      font-size: 11px;
      font-weight: bold;

      break-after: avoid;
      page-break-after: avoid;
    }

    .tabla {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 17px;
      table-layout: fixed;
    }

    .tabla thead {
      display: table-header-group;
    }

    .tabla th {
      background: #19385F;
      color: #FFFFFF;

      padding: 10px 7px;
      text-align: left;

      font-size: 9px;
      font-weight: bold;

      overflow-wrap: anywhere;
    }

    .tabla td {
      background: #F7F9FC;

      border: 1px solid #DCE6F0;

      padding: 9px 7px;

      color: #334155;
      font-size: 9px;

      overflow-wrap: anywhere;
    }

    .tabla tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .detalle {
      margin-bottom: 22px;
    }

    .detalle h3 {
      font-size: 12px;
      font-weight: bold;
      color: #19385F;
      margin: 15px 0;
    }

    .detalle h4 {
      font-size: 10px;
      margin: 14px 0;
      font-weight: bold;
    }

    .detalle p {
      margin: 7px 0;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .resultado-clinico {
      margin-top: 20px;
    }

    .resultado-clinico h3 {
      margin-bottom: 16px;
    }

    .sin-registros {
      color: #64748B;
      margin-bottom: 20px;
    }

    .pie {
      border-top: 1px solid #DCE6F0;
      color: #64748B;

      padding-top: 12px;
      margin-top: 30px;

      font-size: 8px;
      text-align: center;
    }

    @media print {
      body {
        background: #FFFFFF;
      }

      .cabecera,
      .titulo-seccion,
      .tabla th {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      .tabla tr {
        break-inside: avoid;
      }
    }
  </style>

</head>

<body>

  <header class="cabecera">
    <h1>
      LABORATORIO CLÍNICO
    </h1>

    <p>
      HISTORIAL COMPLETO DEL PACIENTE
    </p>
  </header>

  <main>

    ${crearTablaHTML(
      [
        "DATOS DEL PACIENTE",
        "INFORMACIÓN",
      ],
      [
        [
          "Paciente",
          paciente.nombre,
        ],
        [
          "CI",
          paciente.ci,
        ],
        [
          "Teléfono",
          paciente.telefono,
        ],
        [
          "Correo",
          paciente.correo,
        ],
        [
          "Fecha de emisión",
          new Date().toLocaleString(
            "es-BO"
          ),
        ],
      ]
    )}

    ${tituloPDF(
      "RESUMEN DEL HISTORIAL"
    )}

    ${resumen}

    ${contenido}

    <footer class="pie">
      Laboratorio Clínico · Historial de pacientes

      <br />

      Información obtenida de los registros del sistema.
    </footer>

  </main>

</body>

</html>
`;
}

// =====================================================
// EXPORTAR PDF
// =====================================================

async function exportarPDF(
  html: string,
  ventanaWeb?: Window | null
): Promise<void> {
  if (Platform.OS === "web") {
    const ventana =
      ventanaWeb ??
      (
        typeof window !== "undefined"
          ? window.open("", "_blank")
          : null
      );

    if (!ventana) {
      throw new Error(
        "El navegador bloqueó la pestaña del PDF."
      );
    }

    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    ventana.focus();

    // Se imprime el documento generado,
    // no la pantalla de React Native.

    ventana.setTimeout(
      () => {
        if (!ventana.closed) {
          ventana.print();
        }
      },
      500
    );

    return;
  }

  const archivo =
    await Print.printToFileAsync({
      html,
      width: 595,
      height: 842,
    });

  if (
    await Sharing.isAvailableAsync()
  ) {
    await Sharing.shareAsync(
      archivo.uri,
      {
        mimeType: "application/pdf",
        dialogTitle:
          "Historial completo del paciente",
      }
    );
  } else {
    await Print.printAsync({
      html,
    });
  }
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function HistorialPacientes() {
  const router = useRouter();

  const { width } =
    useWindowDimensions();

  const dosColumnas =
    width >= 800;

  const [
    laboratorioId,
    setLaboratorioId,
  ] = useState("");

  const [
    pacientes,
    setPacientes,
  ] = useState<Paciente[]>([]);

  const [
    historialGeneral,
    setHistorialGeneral,
  ] = useState<Historial>(
    historialVacio
  );

  const [
    seleccionado,
    setSeleccionado,
  ] = useState<Paciente | null>(
    null
  );

  const [
    busqueda,
    setBusqueda,
  ] = useState("");

  const [
    cargando,
    setCargando,
  ] = useState(true);

  const [
    actualizando,
    setActualizando,
  ] = useState(false);

  const [
    generandoPDF,
    setGenerandoPDF,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState("");

  // ===================================================
  // CARGAR PACIENTES E HISTORIAL
  // ===================================================

  const cargarDatos = useCallback(
    async (
      id: string
    ): Promise<void> => {
      if (!id) {
        throw new Error(
          "No se identificó el laboratorio."
        );
      }

      const [
        listaPacientes,
        historial,
      ] = await Promise.all([
        consultarColeccion(
          "pacientes",
          id
        ),

        cargarHistorial(id),
      ]);

      const pacientesConvertidos =
        listaPacientes
          .map(convertirPaciente)
          .sort((a, b) =>
            a.nombre.localeCompare(
              b.nombre,
              "es"
            )
          );

      setPacientes(
        pacientesConvertidos
      );

      setHistorialGeneral(
        historial
      );
    },
    []
  );

  // ===================================================
  // VALIDAR SESIÓN
  // ===================================================

  useEffect(() => {
    let activo = true;

    const cancelar =
      onAuthStateChanged(
        auth,
        async (usuarioFirebase) => {
          if (!activo) {
            return;
          }

          setCargando(true);
          setError("");

          if (!usuarioFirebase) {
            setError(
              "Debes iniciar sesión."
            );

            setCargando(false);
            return;
          }

          try {
            const usuarioSnapshot =
              await getDoc(
                doc(
                  db,
                  "usuarios",
                  usuarioFirebase.uid
                )
              );

            if (
              !usuarioSnapshot.exists()
            ) {
              throw new Error(
                "No se encontró el usuario."
              );
            }

            const usuario =
              usuarioSnapshot.data();

            const id =
              cadena(
                usuario.laboratorioId
              );

            if (!id) {
              throw new Error(
                "El usuario no tiene laboratorio asignado."
              );
            }

            if (activo) {
              setLaboratorioId(
                id
              );
            }

            await cargarDatos(
              id
            );
          } catch (e: unknown) {
            if (activo) {
              setError(
                mensajeError(e)
              );
            }
          } finally {
            if (activo) {
              setCargando(false);
            }
          }
        }
      );

    return () => {
      activo = false;
      cancelar();
    };
  }, [cargarDatos]);

  // ===================================================
  // BUSCAR PACIENTES
  // ===================================================

  const pacientesFiltrados =
    useMemo(() => {
      const termino =
        normalizar(
          busqueda
        );

      if (!termino) {
        return pacientes;
      }

      return pacientes.filter(
        (paciente) => {
          const contenido = [
            paciente.nombre,
            paciente.ci,
            paciente.telefono,
          ].join(" ");

          return normalizar(
            contenido
          ).includes(
            termino
          );
        }
      );
    }, [
      pacientes,
      busqueda,
    ]);

  // ===================================================
  // HISTORIAL DEL PACIENTE
  // ===================================================

  const historialPaciente =
    useMemo(() => {
      if (!seleccionado) {
        return historialVacio();
      }

      const resultado =
        historialVacio();

      secciones.forEach(
        (seccion) => {
          resultado[seccion] =
            historialGeneral[
              seccion
            ].filter(
              (registro) =>
                pertenecePaciente(
                  registro,
                  seleccionado.id
                )
            );
        }
      );

      return resultado;
    }, [
      historialGeneral,
      seleccionado,
    ]);

  // ===================================================
  // ACTUALIZAR
  // ===================================================

  const actualizar = async (): Promise<void> => {
    if (
      actualizando ||
      !laboratorioId
    ) {
      return;
    }

    try {
      setActualizando(true);
      setError("");

      await cargarDatos(
        laboratorioId
      );
    } catch (e: unknown) {
      setError(
        mensajeError(e)
      );
    } finally {
      setActualizando(false);
    }
  };

  // ===================================================
  // DESCARGAR HISTORIAL COMPLETO
  // ===================================================

  const descargarPDF = async (): Promise<void> => {
    if (
      !seleccionado ||
      generandoPDF
    ) {
      return;
    }

    // Abrir antes de una operación asíncrona
    // para evitar bloqueos del navegador.

    let ventana: Window | null = null;

    if (
      Platform.OS === "web" &&
      typeof window !== "undefined"
    ) {
      ventana = window.open(
        "",
        "_blank"
      );

      if (!ventana) {
        mostrarError(
          "PDF bloqueado",
          "Permite ventanas emergentes en tu navegador."
        );

        return;
      }

      ventana.document.write(
        "<html><body><h2>Preparando historial...</h2></body></html>"
      );

      ventana.document.close();
    }

    try {
      setGenerandoPDF(true);

      const html =
        construirPDFHistorial(
          seleccionado,
          historialPaciente
        );

      await exportarPDF(
        html,
        ventana
      );
    } catch (e: unknown) {
      if (
        ventana &&
        !ventana.closed
      ) {
        ventana.close();
      }

      mostrarError(
        "Error al generar PDF",
        mensajeError(e)
      );
    } finally {
      setGenerandoPDF(false);
    }
  };

  // ===================================================
  // VOLVER A PACIENTES
  // ===================================================

  const volverPacientes = (): void => {
    setSeleccionado(null);
    setError("");
  };

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <View style={styles.pantalla}>
      <ScrollView
        contentContainerStyle={
          styles.contenido
        }
        keyboardShouldPersistTaps="handled"
      >
        {/* ACCIONES */}

        <View style={styles.acciones}>
          <Boton
            titulo="← Volver al Dashboard"
            onPress={() =>
              router.replace("/")
            }
          />

          <Boton
            titulo={
              actualizando
                ? "Actualizando..."
                : "Actualizar"
            }
            secundario
            disabled={
              actualizando ||
              cargando
            }
            onPress={() => {
              void actualizar();
            }}
          />
        </View>

        {/* ENCABEZADO */}

        <View style={styles.encabezado}>
          <Text style={styles.titulo}>
            Historial de pacientes
          </Text>

          <Text style={styles.descripcion}>
            Consulta las solicitudes,
            órdenes, ventas, muestras
            y todos los resultados
            clínicos de cada paciente.
          </Text>
        </View>

        {/* ERROR */}

        {Boolean(error) && (
          <View style={styles.error}>
            <Text style={styles.errorTexto}>
              {error}
            </Text>
          </View>
        )}

        {/* CARGANDO */}

        {cargando ? (
          <View style={styles.cargando}>
            <ActivityIndicator
              size="large"
              color={COLOR.azul}
            />

            <Text style={styles.sinDatos}>
              Cargando historial...
            </Text>
          </View>
        ) : !seleccionado ? (
          // ===========================================
          // LISTADO DE PACIENTES
          // ===========================================

          <View style={styles.panel}>
            <Text style={styles.panelTitulo}>
              Buscar paciente
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Buscar por nombre, apellido o CI"
              placeholderTextColor="#94A3B8"
              value={busqueda}
              onChangeText={setBusqueda}
            />

            <Text style={styles.contadorTexto}>
              Pacientes encontrados:{" "}
              {pacientesFiltrados.length}
            </Text>

            <View style={styles.gridPacientes}>
              {pacientesFiltrados.map(
                (paciente) => (
                  <View
                    key={paciente.id}
                    style={[
                      styles.tarjetaPaciente,
                      {
                        width: dosColumnas
                          ? "49%"
                          : "100%",
                      },
                    ]}
                  >
                    <Text style={styles.nombrePaciente}>
                      {paciente.nombre}
                    </Text>

                    <Dato
                      etiqueta="CI"
                      valor={paciente.ci}
                    />

                    <Dato
                      etiqueta="Teléfono"
                      valor={paciente.telefono}
                    />

                    <Boton
                      titulo="Ver historial completo"
                      onPress={() =>
                        setSeleccionado(
                          paciente
                        )
                      }
                    />
                  </View>
                )
              )}
            </View>
          </View>
        ) : (
          // ===========================================
          // HISTORIAL COMPLETO
          // ===========================================

          <>
            <View style={styles.acciones}>
              <Boton
                titulo="← Volver a pacientes"
                secundario
                onPress={volverPacientes}
              />

              <Boton
                titulo={
                  generandoPDF
                    ? "Generando PDF..."
                    : "Descargar historial completo PDF"
                }
                disabled={generandoPDF}
                onPress={() => {
                  void descargarPDF();
                }}
              />
            </View>

            {/* DATOS DEL PACIENTE */}

            <View style={styles.panel}>
              <Text style={styles.nombrePaciente}>
                {seleccionado.nombre}
              </Text>

              <Dato
                etiqueta="CI"
                valor={seleccionado.ci}
              />

              <Dato
                etiqueta="Teléfono"
                valor={seleccionado.telefono}
              />

              <Dato
                etiqueta="Correo"
                valor={seleccionado.correo}
              />

              {/* CONTADORES */}

              <View style={styles.estadisticas}>
                {secciones.map(
                  (seccion) => (
                    <View
                      key={seccion}
                      style={styles.estadistica}
                    >
                      <Text
                        style={styles.estadisticaNombre}
                      >
                        {seccion
                          .charAt(0)
                          .toUpperCase() +
                          seccion.slice(1)}
                      </Text>

                      <Text
                        style={styles.estadisticaNumero}
                      >
                        {
                          historialPaciente[
                            seccion
                          ].length
                        }
                      </Text>
                    </View>
                  )
                )}
              </View>
            </View>

            {/* SOLICITUDES */}

            <SeccionHistorial
              titulo="Solicitudes de análisis"
              tipo="solicitudes"
              registros={
                historialPaciente.solicitudes
              }
            />

            {/* ÓRDENES */}

            <SeccionHistorial
              titulo="Órdenes de análisis"
              tipo="ordenes"
              registros={
                historialPaciente.ordenes
              }
            />

            {/* VENTAS */}

            <SeccionHistorial
              titulo="Ventas"
              tipo="ventas"
              registros={
                historialPaciente.ventas
              }
            />

            {/* MUESTRAS */}

            <SeccionHistorial
              titulo="Muestras"
              tipo="muestras"
              registros={
                historialPaciente.muestras
              }
            />

            {/* RESULTADOS CLÍNICOS */}

            <SeccionHistorial
              titulo="Resultados clínicos"
              tipo="resultados"
              registros={
                historialPaciente.resultados
              }
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

// =====================================================
// ESTILOS
// =====================================================

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: COLOR.fondo,
  },

  contenido: {
    width: "100%",
    maxWidth: 1350,
    alignSelf: "center",
    padding: 18,
    paddingBottom: 45,
  },

  acciones: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 18,
  },

  encabezado: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 15,
    padding: 22,
    marginBottom: 19,
  },

  titulo: {
    fontSize: 25,
    fontWeight: "900",
    color: COLOR.oscuro,
    marginBottom: 9,
  },

  descripcion: {
    color: COLOR.gris,
    fontSize: 13,
    lineHeight: 21,
  },

  panel: {
    backgroundColor: COLOR.blanco,
    borderWidth: 1,
    borderColor: COLOR.borde,
    borderRadius: 13,
    padding: 18,
    marginBottom: 16,
  },

  panelTitulo: {
    color: COLOR.oscuro,
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 15,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 13,
    color: COLOR.oscuro,
    marginBottom: 16,
  },

  contadorTexto: {
    color: COLOR.gris,
    fontSize: 12,
    marginBottom: 14,
  },

  gridPacientes: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
  },

  tarjetaPaciente: {
    borderWidth: 1,
    borderColor: COLOR.borde,
    borderRadius: 11,
    backgroundColor: COLOR.blanco,
    padding: 16,
    marginBottom: 7,
  },

  nombrePaciente: {
    color: COLOR.oscuro,
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 12,
  },

  dato: {
    color: "#334155",
    fontSize: 12,
    marginBottom: 8,
    lineHeight: 18,
  },

  datoEtiqueta: {
    color: COLOR.oscuro,
    fontWeight: "800",
  },

  boton: {
    backgroundColor: COLOR.azul,
    borderRadius: 8,
    paddingHorizontal: 17,
    paddingVertical: 12,
    alignSelf: "flex-start",
    marginTop: 5,
  },

  botonSecundario: {
    backgroundColor: "#E2E8F0",
  },

  botonDeshabilitado: {
    opacity: 0.5,
  },

  botonTexto: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12,
  },

  botonTextoSecundario: {
    color: COLOR.oscuro,
  },

  estadisticas: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 18,
  },

  estadistica: {
    flexGrow: 1,
    flexBasis: 120,
    backgroundColor: COLOR.fondo,
    borderWidth: 1,
    borderColor: COLOR.borde,
    borderRadius: 10,
    padding: 13,
  },

  estadisticaNombre: {
    color: COLOR.gris,
    fontSize: 11,
    marginBottom: 7,
  },

  estadisticaNumero: {
    color: COLOR.oscuro,
    fontSize: 22,
    fontWeight: "900",
  },

  tarjetaRegistro: {
    borderWidth: 1,
    borderColor: COLOR.borde,
    borderRadius: 10,
    padding: 15,
    marginBottom: 12,
  },

  nombreRegistro: {
    color: COLOR.oscuro,
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 13,
  },

  subtituloRegistro: {
    color: COLOR.oscuro,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 15,
    marginBottom: 12,
  },

  tablaScroll: {
    marginBottom: 15,
  },

  tablaEncabezado: {
    flexDirection: "row",
    backgroundColor: COLOR.oscuro,
  },

  tablaTitulo: {
    flex: 1,
    color: "#FFFFFF",
    padding: 10,
    fontSize: 10,
    fontWeight: "800",
  },

  tablaFila: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: COLOR.borde,
    backgroundColor: COLOR.blanco,
  },

  tablaCelda: {
    flex: 1,
    color: "#334155",
    padding: 10,
    fontSize: 10,
    lineHeight: 16,
  },

  estado: {
    backgroundColor: "#DCFCE7",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 15,
    alignSelf: "flex-start",
    marginBottom: 12,
  },

  estadoTexto: {
    color: COLOR.verde,
    fontSize: 10,
    fontWeight: "800",
  },

  observaciones: {
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 8,
    marginTop: 14,
  },

  separador: {
    height: 1,
    backgroundColor: COLOR.borde,
    marginVertical: 15,
  },

  sinDatos: {
    color: COLOR.gris,
    fontSize: 12,
    paddingVertical: 12,
  },

  cargando: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },

  error: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    padding: 14,
    marginBottom: 15,
  },

  errorTexto: {
    color: COLOR.rojo,
    fontSize: 12,
    lineHeight: 18,
  },
});