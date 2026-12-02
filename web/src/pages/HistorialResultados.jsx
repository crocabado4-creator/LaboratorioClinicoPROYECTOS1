import { useCallback, useEffect, useMemo, useState } from "react";

import {
  listarInformesFinalizados,
  obtenerLaboratorioInforme,
} from "../services/informeResultadosService";

import { generarPDFResultados } from "../services/pdfResultadosService";

import "./InformesResultados.css";

// =====================================================
// FUNCIONES AUXILIARES
// =====================================================

function texto(valor) {
  return valor === null || valor === undefined
    ? ""
    : String(valor).trim();
}

function nombrePaciente(paciente) {
  if (!paciente) return "Paciente no identificado";

  const completo = texto(paciente.nombreCompleto);

  if (completo) return completo;

  return (
    [
      texto(paciente.nombres ?? paciente.nombre),
      texto(paciente.apellidos ?? paciente.apellido),
    ]
      .filter(Boolean)
      .join(" ") || "Paciente no identificado"
  );
}

function ciPaciente(paciente) {
  return (
    texto(
      paciente?.ci ??
        paciente?.carnet ??
        paciente?.numeroDocumento
    ) || "No registrado"
  );
}

function fechaVisible(valor) {
  if (!valor) return "Sin fecha";

  let fecha;

  if (typeof valor.toDate === "function") {
    fecha = valor.toDate();
  } else if (typeof valor.seconds === "number") {
    fecha = new Date(valor.seconds * 1000);
  } else {
    fecha = new Date(valor);
  }

  return Number.isNaN(fecha.getTime())
    ? "Sin fecha"
    : fecha.toLocaleString("es-BO");
}

function mostrarValor(valor) {
  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return "-";
  }

  if (typeof valor === "object") return "-";

  return String(valor);
}

function mostrarReferencia(parametro) {
  const valor = parametro?.rangoReferencia;

  if (
    valor === null ||
    valor === undefined ||
    valor === "" ||
    typeof valor === "object"
  ) {
    return "No registrada";
  }

  return (
    String(valor)
      .replace(/^Sin referencia general\.\s*/i, "")
      .replace(/^Catálogo actual:\s*/i, "")
      .replace(/\s*\(catálogo actual\)\s*$/i, "")
      .trim() || "No registrada"
  );
}

function responsableValidacion(resultado) {
  return (
    texto(resultado.validadoPorNombre) ||
    texto(resultado.nombreBioquimico) ||
    texto(resultado.bioquimicoNombre) ||
    (typeof resultado.validadoPor === "string"
      ? resultado.validadoPor
      : "") ||
    "No especificado"
  );
}

function mensajeError(error) {
  if (error?.code === "permission-denied") {
    return "No tienes permisos para consultar el historial de este laboratorio.";
  }

  return (
    error?.message ||
    "No se pudo cargar el historial de resultados."
  );
}

// =====================================================
// ESTILOS COMPLEMENTARIOS
// =====================================================

const tituloSeccion = {
  color: "#2563EB",
  fontWeight: 800,
  fontSize: 15,
  margin: "20px 0 12px",
};

const cajaValidacion = {
  marginTop: 15,
  padding: 16,
  borderRadius: 12,
  backgroundColor: "#DCFCE7",
  border: "1px solid #BBF7D0",
};

const informeSeparado = {
  marginBottom: 24,
  padding: 18,
  borderRadius: 14,
  border: "1px solid #E2E8F0",
  backgroundColor: "#FFFFFF",
};

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function HistorialResultados({
  usuario,
  onVolver,
}) {
  const laboratorioId = texto(usuario?.laboratorioId);

  const [informes, setInformes] = useState([]);
  const [laboratorio, setLaboratorio] = useState(null);

  const [pacienteSeleccionado, setPacienteSeleccionado] =
    useState("");

  const [mostrarInformes, setMostrarInformes] = useState(false);

  const [busquedaPaciente, setBusquedaPaciente] = useState("");
  const [busquedaHistorial, setBusquedaHistorial] = useState("");

  const [cargando, setCargando] = useState(true);
  const [pdfGenerando, setPdfGenerando] = useState("");

  const [error, setError] = useState("");

  // ===================================================
  // CARGAR HISTORIAL
  // ===================================================

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");

    if (!laboratorioId) {
      setInformes([]);
      setError("No se identificó el laboratorio.");
      setCargando(false);
      return;
    }

    try {
      const [lista, datosLaboratorio] = await Promise.all([
        listarInformesFinalizados(laboratorioId),
        obtenerLaboratorioInforme(laboratorioId),
      ]);

      setInformes(lista);
      setLaboratorio(datosLaboratorio);

      setPacienteSeleccionado((actual) =>
        lista.some(
          (informe) => informe.pacienteId === actual
        )
          ? actual
          : ""
      );

      if (
        !lista.some(
          (informe) =>
            informe.pacienteId === pacienteSeleccionado
        )
      ) {
        setMostrarInformes(false);
      }
    } catch (errorCarga) {
      console.error("Error cargando historial:", errorCarga);
      setError(mensajeError(errorCarga));
      setInformes([]);
    } finally {
      setCargando(false);
    }
  }, [laboratorioId, pacienteSeleccionado]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // ===================================================
  // AGRUPAR INFORMES POR PACIENTE
  // ===================================================

  const pacientes = useMemo(() => {
    const mapa = new Map();

    informes.forEach((informe) => {
      if (!informe.pacienteId) return;

      const id = informe.pacienteId;

      if (!mapa.has(id)) {
        mapa.set(id, {
          id,
          paciente: informe.paciente,
          informes: [],
        });
      }

      mapa.get(id).informes.push(informe);
    });

    return Array.from(mapa.values()).sort((a, b) =>
      nombrePaciente(a.paciente).localeCompare(
        nombrePaciente(b.paciente),
        "es"
      )
    );
  }, [informes]);

  // ===================================================
  // BUSCAR PACIENTES
  // ===================================================

  const pacientesFiltrados = useMemo(() => {
    const termino = texto(busquedaPaciente).toLowerCase();

    if (!termino) return pacientes;

    return pacientes.filter((item) => {
      const contenido = [
        nombrePaciente(item.paciente),
        ciPaciente(item.paciente),
      ]
        .join(" ")
        .toLowerCase();

      return contenido.includes(termino);
    });
  }, [pacientes, busquedaPaciente]);

  // ===================================================
  // PACIENTE ACTUAL
  // ===================================================

  const pacienteActual =
    pacientes.find(
      (item) => item.id === pacienteSeleccionado
    ) || null;

  // ===================================================
  // TODOS LOS INFORMES DEL PACIENTE
  // ===================================================

  const todosLosInformes = useMemo(() => {
    if (!pacienteSeleccionado) return [];

    const informesPaciente = informes.filter(
      (informe) =>
        informe.pacienteId === pacienteSeleccionado
    );

    const termino = texto(busquedaHistorial).toLowerCase();

    const filtrados = informesPaciente.filter((informe) => {
      if (!termino) return true;

      const contenido = [
        fechaVisible(informe.fechaValidacion),
        ...(informe.resultados || []).flatMap((resultado) => [
          resultado.analisisNombre,
          fechaVisible(resultado.fechaValidacion),
          ...(resultado.parametros || []).flatMap(
            (parametro) => [
              parametro.nombreParametro,
              parametro.valor,
              parametro.unidad,
              parametro.rangoReferencia,
              parametro.observacion,
            ]
          ),
        ]),
      ]
        .map(texto)
        .join(" ")
        .toLowerCase();

      return contenido.includes(termino);
    });

    return filtrados.sort(
      (a, b) =>
        (b.fechaValidacion || 0) -
        (a.fechaValidacion || 0)
    );
  }, [
    informes,
    pacienteSeleccionado,
    busquedaHistorial,
  ]);

  // ===================================================
  // SELECCIONAR PACIENTE
  // ===================================================

  const verInformesPaciente = (id) => {
    setPacienteSeleccionado(id);
    setBusquedaHistorial("");
    setMostrarInformes(true);
    setError("");
  };

  // ===================================================
  // GENERAR PDF INDIVIDUAL
  // ===================================================

  const descargarPDF = async (informe) => {
    if (!informe || pdfGenerando) return;

    setPdfGenerando(informe.ordenId);
    setError("");

    try {
      await generarPDFResultados({
        laboratorio,
        informe,
      });
    } catch (errorPDF) {
      console.error(
        "Error generando PDF del historial:",
        errorPDF
      );

      setError(
        errorPDF?.message ||
          "No se pudo generar el PDF."
      );
    } finally {
      setPdfGenerando("");
    }
  };

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <main className="ir-page">
      {/* ENCABEZADO */}

      <header className="ir-page-header">
        <div>
          <div className="ir-eyebrow">
            RESULTADOS CLÍNICOS
          </div>

          <h1>Historial de resultados</h1>

          <p>
            Consulta todos los informes clínicos
            finalizados de cada paciente.
          </p>
        </div>

        <div className="ir-actions">
          <button
            type="button"
            className="ir-btn ir-btn-secondary"
            onClick={() => void cargar()}
            disabled={cargando}
          >
            {cargando ? "Actualizando..." : "Actualizar"}
          </button>

          <button
            type="button"
            className="ir-btn ir-btn-secondary"
            onClick={() => onVolver?.()}
          >
            ← Volver
          </button>
        </div>
      </header>

      {/* ERRORES */}

      {error && (
        <div className="ir-alert" role="alert">
          {error}
        </div>
      )}

      {/* BÚSQUEDA */}

      <section className="ir-panel ir-filters">
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(250px, 1fr))",
            gap: 16,
          }}
        >
          <div>
            <label htmlFor="historial-paciente">
              Buscar paciente
            </label>

            <input
              id="historial-paciente"
              type="search"
              value={busquedaPaciente}
              onChange={(e) =>
                setBusquedaPaciente(e.target.value)
              }
              placeholder="Nombre, apellido o CI"
            />

            <small>
              {pacientesFiltrados.length} pacientes registrados
            </small>
          </div>

          <div>
            <label htmlFor="historial-busqueda">
              Buscar en el historial
            </label>

            <input
              id="historial-busqueda"
              type="search"
              value={busquedaHistorial}
              onChange={(e) =>
                setBusquedaHistorial(e.target.value)
              }
              placeholder="Análisis, parámetro, resultado o fecha"
              disabled={!mostrarInformes}
            />

            <small>
              Busca entre los informes del paciente seleccionado.
            </small>
          </div>
        </div>
      </section>

      {/* TÍTULO */}

      <div className="ir-list-header">
        <h2>Historial clínico de pacientes</h2>

        <span className="ir-counter">
          {pacientesFiltrados.length} pacientes
        </span>
      </div>

      {/* CARGANDO */}

      {cargando ? (
        <div className="ir-panel ir-empty">
          Cargando historial de resultados...
        </div>
      ) : pacientesFiltrados.length === 0 ? (
        <div className="ir-panel ir-empty">
          No se encontraron pacientes con informes finalizados.
        </div>
      ) : (
        <section className="ir-layout">
          {/* LISTADO DE PACIENTES */}

          <div className="ir-list">
            {pacientesFiltrados.map((item) => {
              const activo =
                pacienteSeleccionado === item.id &&
                mostrarInformes;

              const cantidadInformes =
                item.informes.length;

              return (
                <article
                  key={item.id}
                  className={
                    "ir-panel ir-list-card " +
                    (activo ? "ir-selected" : "")
                  }
                >
                  <div className="ir-card-top">
                    <h2>Historial clínico</h2>

                    <span className="ir-status">
                      Disponible
                    </span>
                  </div>

                  <p>
                    <strong>
                      {nombrePaciente(item.paciente)}
                    </strong>
                  </p>

                  <p>
                    <strong>CI:</strong>{" "}
                    {ciPaciente(item.paciente)}
                  </p>

                  <p>
                    <strong>Informes finalizados:</strong>{" "}
                    {cantidadInformes}
                  </p>

                  <button
                    type="button"
                    className="ir-btn ir-btn-primary"
                    onClick={() =>
                      verInformesPaciente(item.id)
                    }
                    aria-pressed={activo}
                  >
                    Ver informe
                  </button>
                </article>
              );
            })}
          </div>

          {/* TODOS LOS INFORMES DEL PACIENTE */}

          <div className="ir-panel ir-detail">
            {!mostrarInformes || !pacienteActual ? (
              <div className="ir-empty">
                Selecciona un paciente y pulsa
                Ver informe para consultar
                todos sus resultados clínicos.
              </div>
            ) : (
              <>
                {/* ENCABEZADO */}

                <div className="ir-detail-header">
                  <div>
                    <div className="ir-eyebrow">
                      HISTORIAL DE RESULTADOS
                    </div>

                    <h2>
                      Historial clínico completo
                    </h2>

                    <p className="ir-muted">
                      {todosLosInformes.length} informes
                      finalizados disponibles
                    </p>
                  </div>
                </div>

                {/* DATOS DEL PACIENTE */}

                <h3 style={tituloSeccion}>
                  INFORMACIÓN DEL PACIENTE
                </h3>

                <div className="ir-patient-grid">
                  <div>
                    <span>PACIENTE</span>

                    <strong>
                      {nombrePaciente(
                        pacienteActual.paciente
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>DOCUMENTO DE IDENTIDAD</span>

                    <strong>
                      {ciPaciente(
                        pacienteActual.paciente
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>LABORATORIO</span>

                    <strong>
                      {texto(laboratorio?.nombreVisible) ||
                        texto(laboratorio?.nombre) ||
                        "Laboratorio clínico"}
                    </strong>
                  </div>

                  <div>
                    <span>TOTAL DE INFORMES</span>

                    <strong>
                      {pacienteActual.informes.length}
                    </strong>
                  </div>
                </div>

                {/* LISTADO COMPLETO */}

                <h3 style={tituloSeccion}>
                  TODOS LOS INFORMES DEL PACIENTE
                </h3>

                {todosLosInformes.length === 0 ? (
                  <div className="ir-empty">
                    No hay informes que coincidan
                    con la búsqueda.
                  </div>
                ) : (
                  todosLosInformes.map(
                    (informe, indiceInforme) => (
                      <div
                        key={informe.ordenId}
                        style={informeSeparado}
                      >
                        {/* ENCABEZADO DEL INFORME */}

                        <div className="ir-detail-header">
                          <div>
                            <div className="ir-eyebrow">
                              INFORME CLÍNICO
                            </div>

                            <h3>
                              Informe {indiceInforme + 1}
                            </h3>

                            <p className="ir-muted">
                              Fecha:{" "}
                              {fechaVisible(
                                informe.fechaValidacion
                              )}
                            </p>
                          </div>

                          <button
                            type="button"
                            className="ir-btn ir-btn-primary"
                            onClick={() =>
                              void descargarPDF(informe)
                            }
                            disabled={Boolean(pdfGenerando)}
                          >
                            {pdfGenerando === informe.ordenId
                              ? "Generando..."
                              : "Descargar PDF"}
                          </button>
                        </div>

                        {/* RESULTADOS DEL INFORME */}

                        {(informe.resultados || []).map(
                          (resultado, indiceResultado) => (
                            <section
                              key={
                                resultado.id ||
                                indiceResultado
                              }
                              className="ir-result"
                            >
                              <div className="ir-result-header">
                                <h3>
                                  {indiceResultado + 1}.{" "}
                                  {resultado.analisisNombre ||
                                    "Análisis clínico"}
                                </h3>

                                <span className="ir-status">
                                  Validado
                                </span>
                              </div>

                              <h4 style={tituloSeccion}>
                                VALORES POR PARÁMETROS
                              </h4>

                              <div className="ir-table-scroll">
                                <table className="ir-table">
                                  <thead>
                                    <tr>
                                      <th>PARÁMETRO</th>
                                      <th>RESULTADO</th>
                                      <th>UNIDAD</th>
                                      <th>REFERENCIA</th>
                                      <th>OBSERVACIÓN</th>
                                    </tr>
                                  </thead>

                                  <tbody>
                                    {(resultado.parametros || [])
                                      .length > 0 ? (
                                      resultado.parametros.map(
                                        (parametro, posicion) => (
                                          <tr
                                            key={
                                              parametro.parametroId ||
                                              posicion
                                            }
                                          >
                                            <td>
                                              {mostrarValor(
                                                parametro.nombreParametro
                                              )}
                                            </td>

                                            <td>
                                              <strong>
                                                {mostrarValor(
                                                  parametro.valor
                                                )}
                                              </strong>
                                            </td>

                                            <td>
                                              {mostrarValor(
                                                parametro.unidad
                                              )}
                                            </td>

                                            <td>
                                              {mostrarReferencia(
                                                parametro
                                              )}
                                            </td>

                                            <td>
                                              {mostrarValor(
                                                parametro.observacion
                                              )}
                                            </td>
                                          </tr>
                                        )
                                      )
                                    ) : (
                                      <tr>
                                        <td colSpan={5}>
                                          No hay parámetros registrados.
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>

                              {/* VALIDACIÓN */}

                              <div style={cajaValidacion}>
                                <h4
                                  style={{
                                    margin: "0 0 12px",
                                    color: "#15803D",
                                  }}
                                >
                                  RESULTADO VALIDADO
                                </h4>

                                <p>
                                  <strong>Estado:</strong>{" "}
                                  Validado
                                </p>

                                <p>
                                  <strong>Validado por:</strong>{" "}
                                  {responsableValidacion(
                                    resultado
                                  )}
                                </p>

                                <p>
                                  <strong>Fecha:</strong>{" "}
                                  {fechaVisible(
                                    resultado.fechaValidacion
                                  )}
                                </p>

                                {texto(
                                  resultado.observaciones
                                ) && (
                                  <p>
                                    <strong>Observaciones:</strong>{" "}
                                    {texto(
                                      resultado.observaciones
                                    )}
                                  </p>
                                )}
                              </div>
                            </section>
                          )
                        )}
                      </div>
                    )
                  )
                )}
              </>
            )}
          </div>
        </section>
      )}
    </main>
  );
}