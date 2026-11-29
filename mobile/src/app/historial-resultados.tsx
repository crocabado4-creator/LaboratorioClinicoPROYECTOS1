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

import { router } from "expo-router";

import {
  listarInformesFinalizados,
  type InformeClinico,
  type ParametroInforme,
} from "../services/informeResultadosService";

import {
  generarPDFHistorialPaciente,
} from "../services/pdfResultadosService";

// =====================================================
// TIPOS
// =====================================================

type OrdenPaciente = {
  id: string;
  ordenId: string;
  numeroOrden: string;
  fecha: string;
  resultados: InformeClinico[];
};

type HistorialPaciente = {
  id: string;
  pacienteId: string;
  nombre: string;
  ci: string;
  laboratorioId: string;
  laboratorioNombre: string;
  ordenes: OrdenPaciente[];
  resultados: InformeClinico[];
};

// =====================================================
// COLORES
// =====================================================

const C = {
  azul: "#2563EB",
  oscuro: "#19385F",
  fondo: "#F1F5F9",
  blanco: "#FFFFFF",
  texto: "#19385F",
  secundario: "#64748B",
  borde: "#DCE5EF",
  verde: "#15803D",
  verdeFondo: "#DCFCE7",
  rojo: "#DC2626",
  rojoFondo: "#FEE2E2",
};

// =====================================================
// UTILIDADES
// =====================================================

function texto(valor: unknown): string {
  if (
    valor === null ||
    valor === undefined ||
    typeof valor === "object"
  ) {
    return "";
  }

  return String(valor).trim();
}

function mostrar(valor: unknown): string {
  return texto(valor) || "-";
}

function normalizar(valor: unknown): string {
  return texto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function mensajeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Ocurrió un error al consultar el historial.";
}

function fechaNumero(valor: unknown): number {
  const contenido = texto(valor);

  if (!contenido || contenido === "-") {
    return 0;
  }

  // Formato habitual: DD/MM/YYYY, HH:MM
  const partes = contenido.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})/
  );

  if (partes) {
    const dia = Number(partes[1]);
    const mes = Number(partes[2]) - 1;
    const anio = Number(partes[3]);

    return new Date(anio, mes, dia).getTime();
  }

  const resultado = Date.parse(contenido);

  return Number.isNaN(resultado) ? 0 : resultado;
}

function fechaInforme(informe: InformeClinico): string {
  return (
    texto(informe.fechaValidacion) ||
    texto(informe.fechaRegistro) ||
    "-"
  );
}

function clavePaciente(informe: InformeClinico): string {
  const laboratorio = texto(informe.laboratorioId);

  const pacienteId = texto(informe.pacienteId);

  if (pacienteId) {
    return `${laboratorio}:id:${pacienteId}`;
  }

  const ci = normalizar(informe.pacienteCI);

  if (ci && ci !== "-") {
    return `${laboratorio}:ci:${ci}`;
  }

  // Sin ID ni CI no se fusionan pacientes
  // únicamente porque tengan el mismo nombre.
  return `${laboratorio}:resultado:${informe.id}`;
}

function nombrePaciente(informe: InformeClinico): string {
  return (
    texto(informe.pacienteNombre) ||
    "Paciente no identificado"
  );
}

// =====================================================
// AGRUPAR TODOS LOS RESULTADOS POR PACIENTE
// =====================================================

function agruparPorPaciente(
  informes: InformeClinico[]
): HistorialPaciente[] {
  const pacientes = new Map<
    string,
    HistorialPaciente
  >();

  for (const informe of informes) {
    const clave = clavePaciente(informe);

    let paciente = pacientes.get(clave);

    if (!paciente) {
      paciente = {
        id: clave,

        pacienteId: texto(informe.pacienteId),

        nombre: nombrePaciente(informe),

        ci: mostrar(informe.pacienteCI),

        laboratorioId: texto(
          informe.laboratorioId
        ),

        laboratorioNombre: mostrar(
          informe.laboratorioNombre
        ),

        ordenes: [],

        resultados: [],
      };

      pacientes.set(clave, paciente);
    }

    // Evitar resultados repetidos.

    if (
      paciente.resultados.some(
        (resultado) => resultado.id === informe.id
      )
    ) {
      continue;
    }

    paciente.resultados.push(informe);

    const ordenId = texto(informe.ordenId);

    const claveOrden = ordenId
      ? `orden:${ordenId}`
      : `individual:${informe.id}`;

    let orden = paciente.ordenes.find(
      (item) => item.id === claveOrden
    );

    if (!orden) {
      orden = {
        id: claveOrden,

        ordenId,

        numeroOrden:
          texto(informe.numeroOrden) ||
          ordenId ||
          "Sin número",

        fecha: fechaInforme(informe),

        resultados: [],
      };

      paciente.ordenes.push(orden);
    }

    orden.resultados.push(informe);

    if (
      fechaNumero(fechaInforme(informe)) >
      fechaNumero(orden.fecha)
    ) {
      orden.fecha = fechaInforme(informe);
    }
  }

  const resultado = Array.from(pacientes.values());

  for (const paciente of resultado) {
    paciente.resultados.sort(
      (a, b) =>
        fechaNumero(fechaInforme(b)) -
        fechaNumero(fechaInforme(a))
    );

    paciente.ordenes.sort(
      (a, b) =>
        fechaNumero(b.fecha) -
        fechaNumero(a.fecha)
    );
  }

  resultado.sort((a, b) =>
    a.nombre.localeCompare(b.nombre, "es")
  );

  return resultado;
}

// =====================================================
// PARÁMETROS DEL ANÁLISIS
// =====================================================

function parametrosInforme(
  informe: InformeClinico
): ParametroInforme[] {
  if (
    Array.isArray(informe.parametros) &&
    informe.parametros.length > 0
  ) {
    return informe.parametros;
  }

  return [
    {
      id: `general-${informe.id}`,

      nombre: mostrar(informe.analisisNombre),

      valor: texto(informe.valorResultado),

      unidad: texto(informe.unidad),

      referencia: texto(informe.referencia),

      observacion: texto(informe.observaciones),
    },
  ];
}

// =====================================================
// COMPONENTE: TABLA CLÍNICA
// =====================================================

function TablaResultado({
  informe,
}: {
  informe: InformeClinico;
}) {
  const parametros = parametrosInforme(informe);

  return (
    <View style={styles.analisis}>

      <View style={styles.analisisEncabezado}>

        <Text style={styles.analisisNombre}>
          {mostrar(informe.analisisNombre)}
        </Text>

        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>
            Validado
          </Text>
        </View>

      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
      >
        <View style={styles.tabla}>

          <View style={styles.tablaEncabezado}>

            <Text style={styles.columnaNombre}>
              PARÁMETRO
            </Text>

            <Text style={styles.columnaResultado}>
              RESULTADO
            </Text>

            <Text style={styles.columnaUnidad}>
              UNIDAD
            </Text>

            <Text style={styles.columnaReferencia}>
              REFERENCIA
            </Text>

            <Text style={styles.columnaObservacion}>
              OBSERVACIÓN
            </Text>

          </View>

          {parametros.map((parametro, indice) => (
            <View
              key={`${parametro.id}-${indice}`}
              style={styles.tablaFila}
            >

              <Text style={styles.celdaNombre}>
                {mostrar(parametro.nombre)}
              </Text>

              <Text style={styles.celdaResultado}>
                {texto(parametro.valor) ||
                  "Sin resultado registrado"}
              </Text>

              <Text style={styles.celdaUnidad}>
                {mostrar(parametro.unidad)}
              </Text>

              <Text style={styles.celdaReferencia}>
                {mostrar(parametro.referencia)}
              </Text>

              <Text style={styles.celdaObservacion}>
                {mostrar(parametro.observacion)}
              </Text>

            </View>
          ))}

        </View>
      </ScrollView>

      <View style={styles.validacion}>

        <Text style={styles.validacionTexto}>
          Validado por:{" "}
          {mostrar(informe.validadoPorNombre)}
        </Text>

        <Text style={styles.validacionTexto}>
          Fecha: {fechaInforme(informe)}
        </Text>

      </View>

    </View>
  );
}

// =====================================================
// COMPONENTE: ORDEN Y MUESTRAS
// =====================================================

function DetalleOrden({
  orden,
}: {
  orden: OrdenPaciente;
}) {
  return (
    <View style={styles.ordenDetalle}>

      <View style={styles.ordenEncabezado}>

        <View style={{ flex: 1 }}>

          <Text style={styles.ordenTitulo}>
            Orden: {orden.numeroOrden}
          </Text>

          <Text style={styles.ordenFecha}>
            Fecha: {orden.fecha}
          </Text>

          <Text style={styles.ordenCantidad}>
            {orden.resultados.length} análisis
          </Text>

        </View>

        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>
            Finalizado
          </Text>
        </View>

      </View>

      {orden.resultados.map((informe) => (
        <View
          key={informe.id}
          style={styles.resultadoContenedor}
        >

          {/* INFORMACIÓN DE LA MUESTRA */}

          <View style={styles.muestraPanel}>

            <Text style={styles.muestraTitulo}>
              MUESTRA CLÍNICA
            </Text>

            <View style={styles.muestraDatos}>

              <View style={styles.muestraCampo}>

                <Text style={styles.campoEtiqueta}>
                  Número de muestra
                </Text>

                <Text style={styles.campoValor}>
                  {mostrar(
                    informe.numeroMuestra ||
                    informe.muestraId
                  )}
                </Text>

              </View>

              <View style={styles.muestraCampo}>

                <Text style={styles.campoEtiqueta}>
                  Tipo de muestra
                </Text>

                <Text style={styles.campoValor}>
                  {mostrar(informe.tipoMuestra)}
                </Text>

              </View>

              <View style={styles.muestraCampo}>

                <Text style={styles.campoEtiqueta}>
                  Fecha de toma
                </Text>

                <Text style={styles.campoValor}>
                  {mostrar(informe.fechaToma)}
                </Text>

              </View>

              <View style={styles.muestraCampo}>

                <Text style={styles.campoEtiqueta}>
                  Estado
                </Text>

                <Text style={styles.campoValor}>
                  {mostrar(informe.estado)}
                </Text>

              </View>

            </View>

          </View>

          {/* RESULTADOS */}

          <TablaResultado informe={informe} />

        </View>
      ))}

    </View>
  );
}

// =====================================================
// PANTALLA PRINCIPAL
// =====================================================

export default function HistorialResultados() {
  const { width } = useWindowDimensions();

  const escritorio = width >= 850;

  // ===================================================
  // ESTADOS
  // ===================================================

  const [informes, setInformes] =
    useState<InformeClinico[]>([]);

  const [seleccionadoId, setSeleccionadoId] =
    useState("");

  const [busqueda, setBusqueda] =
    useState("");

  const [cargando, setCargando] =
    useState(true);

  const [actualizando, setActualizando] =
    useState(false);

  const [generandoPDF, setGenerandoPDF] =
    useState(false);

  const [error, setError] =
    useState("");

  // ===================================================
  // CONSULTAR HISTORIAL
  // ===================================================

  const cargarHistorial = useCallback(
    async (actualizar = false): Promise<void> => {
      try {
        if (actualizar) {
          setActualizando(true);
        } else {
          setCargando(true);
        }

        setError("");

        const datos =
          await listarInformesFinalizados();

        setInformes(datos);
      } catch (e: unknown) {
        setError(mensajeError(e));
      } finally {
        setCargando(false);
        setActualizando(false);
      }
    },
    []
  );

  useEffect(() => {
    void cargarHistorial();
  }, [cargarHistorial]);

  // ===================================================
  // HISTORIALES AGRUPADOS
  // ===================================================

  const pacientes = useMemo(
    () => agruparPorPaciente(informes),
    [informes]
  );

  // ===================================================
  // FILTRAR PACIENTES
  // ===================================================

  const pacientesFiltrados = useMemo(() => {
    const termino = normalizar(busqueda);

    if (!termino) {
      return pacientes;
    }

    return pacientes.filter((paciente) => {
      const contenido = [
        paciente.nombre,
        paciente.ci,

        ...paciente.ordenes.map(
          (orden) => orden.numeroOrden
        ),

        ...paciente.resultados.map(
          (informe) => informe.analisisNombre
        ),
      ].join(" ");

      return normalizar(contenido).includes(
        termino
      );
    });
  }, [pacientes, busqueda]);

  // ===================================================
  // PACIENTE SELECCIONADO
  // ===================================================

  const seleccionado = useMemo(() => {
    return (
      pacientes.find(
        (paciente) => paciente.id === seleccionadoId
      ) || null
    );
  }, [pacientes, seleccionadoId]);

  // ===================================================
  // CONTADORES
  // ===================================================

  const totalResultados = pacientes.reduce(
    (total, paciente) =>
      total + paciente.resultados.length,
    0
  );

  const totalOrdenes = pacientes.reduce(
    (total, paciente) =>
      total + paciente.ordenes.length,
    0
  );

  // ===================================================
  // GENERAR PDF COMPLETO DEL PACIENTE
  // ===================================================

  const descargarPDF = async (): Promise<void> => {
    if (!seleccionado || generandoPDF) {
      return;
    }

    try {
      setGenerandoPDF(true);
      setError("");

      await generarPDFHistorialPaciente(
        seleccionado.resultados
      );
    } catch (e: unknown) {
      const mensaje = mensajeError(e);

      setError(mensaje);

      if (Platform.OS !== "web") {
        Alert.alert(
          "Error al generar PDF",
          mensaje
        );
      }
    } finally {
      setGenerandoPDF(false);
    }
  };

  // ===================================================
  // VOLVER
  // ===================================================

  const volver = (): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <View style={styles.pantalla}>

      <ScrollView
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
      >

        {/* ENCABEZADO */}

        <View style={styles.encabezado}>

          <View style={{ flex: 1 }}>

            <Text style={styles.etiquetaSuperior}>
              RESULTADOS CLÍNICOS
            </Text>

            <Text style={styles.titulo}>
              Historial de resultados
            </Text>

            <Text style={styles.subtitulo}>
              Consulta todas las muestras, órdenes y
              resultados clínicos registrados de cada paciente.
            </Text>

          </View>

          <View style={styles.acciones}>

            <Pressable
              style={styles.botonGris}
              disabled={cargando || actualizando}
              onPress={() =>
                void cargarHistorial(true)
              }
            >

              <Text style={styles.textoGris}>
                {actualizando
                  ? "Actualizando..."
                  : "Actualizar"}
              </Text>

            </Pressable>

            <Pressable
              style={styles.botonGris}
              onPress={volver}
            >

              <Text style={styles.textoGris}>
                Volver
              </Text>

            </Pressable>

          </View>

        </View>

        {/* ESTADÍSTICAS */}

        <View style={styles.estadisticas}>

          <View style={styles.estadistica}>

            <Text style={styles.estadisticaEtiqueta}>
              Pacientes con resultados
            </Text>

            <Text style={styles.estadisticaNumero}>
              {pacientes.length}
            </Text>

          </View>

          <View style={styles.estadistica}>

            <Text style={styles.estadisticaEtiqueta}>
              Órdenes registradas
            </Text>

            <Text style={styles.estadisticaNumero}>
              {totalOrdenes}
            </Text>

          </View>

          <View style={styles.estadistica}>

            <Text style={styles.estadisticaEtiqueta}>
              Resultados clínicos
            </Text>

            <Text style={styles.estadisticaNumero}>
              {totalResultados}
            </Text>

          </View>

        </View>

        {/* BUSCADOR */}

        <View style={styles.buscador}>

          <Text style={styles.etiqueta}>
            Buscar paciente o historial
          </Text>

          <TextInput
            style={styles.input}
            placeholder="Nombre, CI, orden o análisis"
            placeholderTextColor="#94A3B8"
            value={busqueda}
            onChangeText={setBusqueda}
          />

          <Text style={styles.contador}>
            {pacientesFiltrados.length} paciente(s)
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

        {/* CONTENIDO */}

        {cargando ? (
          <View style={styles.cargando}>

            <ActivityIndicator
              size="large"
              color={C.azul}
            />

            <Text style={styles.mensaje}>
              Cargando historiales clínicos...
            </Text>

          </View>
        ) : pacientesFiltrados.length === 0 ? (
          <View style={styles.panelVacio}>

            <Text style={styles.mensaje}>
              No se encontraron pacientes con resultados.
            </Text>

          </View>
        ) : (
          <View
            style={[
              styles.layout,
              escritorio && styles.layoutEscritorio,
            ]}
          >

            {/* LISTADO DE PACIENTES */}

            <View
              style={[
                styles.listaPacientes,
                escritorio && styles.listaEscritorio,
              ]}
            >

              {pacientesFiltrados.map((paciente) => (
                <View
                  key={paciente.id}
                  style={[
                    styles.tarjetaPaciente,

                    seleccionadoId === paciente.id &&
                      styles.tarjetaActiva,
                  ]}
                >

                  <View style={styles.filaTitulo}>

                    <Text style={styles.nombrePaciente}>
                      {paciente.nombre}
                    </Text>

                    <View style={styles.badge}>
                      <Text style={styles.badgeTexto}>
                        Historial
                      </Text>
                    </View>

                  </View>

                  <Text style={styles.dato}>
                    CI: {paciente.ci}
                  </Text>

                  <Text style={styles.dato}>
                    Órdenes: {paciente.ordenes.length}
                  </Text>

                  <Text style={styles.dato}>
                    Análisis: {paciente.resultados.length}
                  </Text>

                  <Text style={styles.dato}>
                    Última validación:{" "}
                    {paciente.resultados.length > 0
                      ? fechaInforme(paciente.resultados[0])
                      : "-"}
                  </Text>

                  <Pressable
                    style={styles.botonConsultar}
                    onPress={() =>
                      setSeleccionadoId(paciente.id)
                    }
                  >

                    <Text style={styles.textoBlanco}>
                      Consultar historial
                    </Text>

                  </Pressable>

                </View>
              ))}

            </View>

            {/* HISTORIAL COMPLETO */}

            <View style={styles.panelDetalle}>

              {!seleccionado ? (
                <View style={styles.detalleVacio}>

                  <Text style={styles.mensaje}>
                    Selecciona un paciente para consultar
                    todas sus muestras y resultados clínicos.
                  </Text>

                </View>
              ) : (
                <>

                  {/* CABECERA */}

                  <View style={styles.detalleEncabezado}>

                    <View style={{ flex: 1 }}>

                      <Text style={styles.detalleEtiqueta}>
                        HISTORIAL CLÍNICO COMPLETO
                      </Text>

                      <Text style={styles.detallePaciente}>
                        {seleccionado.nombre}
                      </Text>

                      <Text style={styles.dato}>
                        {seleccionado.ordenes.length} órdenes
                        {" · "}
                        {seleccionado.resultados.length} análisis
                      </Text>

                    </View>

                    <Pressable
                      style={[
                        styles.botonPDF,
                        generandoPDF && styles.deshabilitado,
                      ]}
                      disabled={generandoPDF}
                      onPress={() => void descargarPDF()}
                    >

                      {generandoPDF ? (
                        <ActivityIndicator
                          color={C.blanco}
                          size="small"
                        />
                      ) : (
                        <Text style={styles.textoBlanco}>
                          Generar PDF
                        </Text>
                      )}

                    </Pressable>

                  </View>

                  {/* DATOS DEL PACIENTE */}

                  <View style={styles.datosPaciente}>

                    <View style={styles.campoPaciente}>

                      <Text style={styles.campoEtiqueta}>
                        PACIENTE
                      </Text>

                      <Text style={styles.campoValor}>
                        {seleccionado.nombre}
                      </Text>

                    </View>

                    <View style={styles.campoPaciente}>

                      <Text style={styles.campoEtiqueta}>
                        DOCUMENTO DE IDENTIDAD
                      </Text>

                      <Text style={styles.campoValor}>
                        {seleccionado.ci}
                      </Text>

                    </View>

                    <View style={styles.campoPaciente}>

                      <Text style={styles.campoEtiqueta}>
                        LABORATORIO
                      </Text>

                      <Text style={styles.campoValor}>
                        {seleccionado.laboratorioNombre}
                      </Text>

                    </View>

                    <View style={styles.campoPaciente}>

                      <Text style={styles.campoEtiqueta}>
                        TOTAL DE ANÁLISIS
                      </Text>

                      <Text style={styles.campoValor}>
                        {seleccionado.resultados.length}
                      </Text>

                    </View>

                  </View>

                  {/* HISTORIAL DE ÓRDENES Y MUESTRAS */}

                  <Text style={styles.tituloSeccion}>
                    HISTORIAL DE MUESTRAS Y RESULTADOS
                  </Text>

                  {seleccionado.ordenes.map((orden) => (
                    <DetalleOrden
                      key={orden.id}
                      orden={orden}
                    />
                  ))}

                </>
              )}

            </View>

          </View>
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
    backgroundColor: C.fondo,
  },

  contenido: {
    padding: 18,
    paddingBottom: 50,
  },

  encabezado: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 20,
  },

  etiquetaSuperior: {
    color: C.azul,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
    marginBottom: 8,
  },

  titulo: {
    color: C.oscuro,
    fontSize: 27,
    fontWeight: "900",
  },

  subtitulo: {
    color: C.secundario,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  acciones: {
    flexDirection: "row",
    gap: 8,
  },

  botonGris: {
    backgroundColor: "#E2E8F0",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 9,
  },

  textoGris: {
    color: C.oscuro,
    fontSize: 12,
    fontWeight: "800",
  },

  estadisticas: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 17,
  },

  estadistica: {
    flex: 1,
    backgroundColor: C.blanco,
    padding: 15,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 12,
  },

  estadisticaEtiqueta: {
    color: C.secundario,
    fontSize: 11,
    marginBottom: 9,
  },

  estadisticaNumero: {
    color: C.oscuro,
    fontSize: 25,
    fontWeight: "900",
  },

  buscador: {
    backgroundColor: C.blanco,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 13,
    padding: 15,
    marginBottom: 17,
  },

  etiqueta: {
    color: C.oscuro,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 10,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    minHeight: 44,
    paddingHorizontal: 12,
    color: C.texto,
    backgroundColor: C.blanco,
    fontSize: 12,
  },

  contador: {
    color: C.secundario,
    textAlign: "right",
    fontSize: 11,
    marginTop: 10,
  },

  error: {
    backgroundColor: C.rojoFondo,
    padding: 14,
    borderRadius: 10,
    marginBottom: 15,
  },

  errorTexto: {
    color: C.rojo,
    fontSize: 12,
  },

  cargando: {
    alignItems: "center",
    padding: 35,
  },

  mensaje: {
    color: C.secundario,
    textAlign: "center",
    fontSize: 13,
    lineHeight: 20,
  },

  panelVacio: {
    padding: 25,
    borderRadius: 12,
    backgroundColor: C.blanco,
  },

  layout: {
    gap: 13,
  },

  layoutEscritorio: {
    flexDirection: "row",
    alignItems: "flex-start",
  },

  listaPacientes: {
    gap: 10,
  },

  listaEscritorio: {
    width: "33%",
  },

  tarjetaPaciente: {
    backgroundColor: C.blanco,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 13,
    padding: 15,
    marginBottom: 10,
  },

  tarjetaActiva: {
    borderWidth: 2,
    borderColor: C.oscuro,
  },

  filaTitulo: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },

  nombrePaciente: {
    color: C.oscuro,
    fontSize: 14,
    fontWeight: "900",
    flex: 1,
  },

  dato: {
    color: C.secundario,
    fontSize: 12,
    marginTop: 8,
  },

  badge: {
    backgroundColor: C.verdeFondo,
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },

  badgeTexto: {
    color: C.verde,
    fontSize: 10,
    fontWeight: "800",
  },

  botonConsultar: {
    backgroundColor: C.oscuro,
    padding: 12,
    borderRadius: 9,
    alignItems: "center",
    marginTop: 14,
  },

  textoBlanco: {
    color: C.blanco,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
  },

  panelDetalle: {
    flex: 1,
    minWidth: 0,
    backgroundColor: C.blanco,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 14,
    padding: 15,
  },

  detalleVacio: {
    minHeight: 170,
    justifyContent: "center",
  },

  detalleEncabezado: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 18,
  },

  detalleEtiqueta: {
    color: C.azul,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },

  detallePaciente: {
    color: C.oscuro,
    fontSize: 19,
    fontWeight: "900",
  },

  botonPDF: {
    backgroundColor: C.oscuro,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 9,
    minWidth: 110,
    alignItems: "center",
  },

  deshabilitado: {
    opacity: 0.6,
  },

  datosPaciente: {
    backgroundColor: "#F5F8FC",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borde,
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 18,
  },

  campoPaciente: {
    width: "50%",
    padding: 9,
  },

  campoEtiqueta: {
    color: C.secundario,
    fontSize: 10,
    marginBottom: 7,
  },

  campoValor: {
    color: C.oscuro,
    fontSize: 12,
    fontWeight: "800",
  },

  tituloSeccion: {
    color: C.azul,
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 15,
  },

  ordenDetalle: {
    marginBottom: 22,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 12,
    padding: 12,
  },

  ordenEncabezado: {
    backgroundColor: "#EFF6FF",
    borderRadius: 9,
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 13,
  },

  ordenTitulo: {
    color: C.oscuro,
    fontSize: 14,
    fontWeight: "900",
  },

  ordenFecha: {
    color: C.secundario,
    fontSize: 11,
    marginTop: 6,
  },

  ordenCantidad: {
    color: C.secundario,
    fontSize: 11,
    marginTop: 6,
  },

  resultadoContenedor: {
    marginBottom: 12,
  },

  muestraPanel: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 9,
    padding: 12,
    marginBottom: 10,
  },

  muestraTitulo: {
    color: C.azul,
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 10,
  },

  muestraDatos: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  muestraCampo: {
    width: "50%",
    padding: 5,
  },

  analisis: {
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 11,
    overflow: "hidden",
    marginBottom: 10,
  },

  analisisEncabezado: {
    backgroundColor: "#F5F8FC",
    padding: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  analisisNombre: {
    color: C.oscuro,
    fontSize: 13,
    fontWeight: "900",
    flex: 1,
  },

  tabla: {
    minWidth: 750,
  },

  tablaEncabezado: {
    flexDirection: "row",
    backgroundColor: "#EFF6FF",
  },

  columnaNombre: {
    width: 190,
    padding: 11,
    color: C.oscuro,
    fontSize: 10,
    fontWeight: "900",
  },

  columnaResultado: {
    width: 125,
    padding: 11,
    color: C.oscuro,
    fontSize: 10,
    fontWeight: "900",
  },

  columnaUnidad: {
    width: 105,
    padding: 11,
    color: C.oscuro,
    fontSize: 10,
    fontWeight: "900",
  },

  columnaReferencia: {
    width: 145,
    padding: 11,
    color: C.oscuro,
    fontSize: 10,
    fontWeight: "900",
  },

  columnaObservacion: {
    width: 185,
    padding: 11,
    color: C.oscuro,
    fontSize: 10,
    fontWeight: "900",
  },

  tablaFila: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderColor: C.borde,
  },

  celdaNombre: {
    width: 190,
    padding: 11,
    fontSize: 11,
    color: C.texto,
    fontWeight: "700",
  },

  celdaResultado: {
    width: 125,
    padding: 11,
    fontSize: 11,
    color: C.texto,
    fontWeight: "700",
  },

  celdaUnidad: {
    width: 105,
    padding: 11,
    fontSize: 11,
    color: C.texto,
  },

  celdaReferencia: {
    width: 145,
    padding: 11,
    fontSize: 11,
    color: C.texto,
  },

  celdaObservacion: {
    width: 185,
    padding: 11,
    fontSize: 11,
    color: C.texto,
  },

  validacion: {
    padding: 13,
    borderTopWidth: 1,
    borderColor: C.borde,
  },

  validacionTexto: {
    color: C.secundario,
    fontSize: 11,
    marginTop: 4,
  },
});