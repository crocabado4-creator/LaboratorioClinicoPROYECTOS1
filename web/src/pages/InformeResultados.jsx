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

  if (typeof valor === "object") {
    return "-";
  }

  return String(valor);
}

function mostrarReferencia(parametro) {
  const referencia = parametro?.rangoReferencia;

  if (
    referencia === null ||
    referencia === undefined ||
    referencia === ""
  ) {
    return "No registrada";
  }

  if (typeof referencia === "object") {
    return "No registrada";
  }

  return (
    String(referencia)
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
    return "No tienes permisos para consultar los informes de este laboratorio.";
  }

  return (
    error?.message ||
    "No se pudieron cargar los informes clínicos."
  );
}

// =====================================================
// ESTILOS COMPLEMENTARIOS
// =====================================================

const tituloSeccion = {
  color: "#2563EB",
  fontWeight: 800,
  fontSize: 15,
  margin: "22px 0 12px",
};

const cajaValidacion = {
  marginTop: 16,
  padding: 16,
  borderRadius: 12,
  backgroundColor: "#DCFCE7",
  border: "1px solid #BBF7D0",
};

const datoValidacion = {
  margin: "6px 0",
  color: "#334155",
  fontSize: 13,
};

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function InformeResultados({
  usuario,
  onVolver,
}) {
  const laboratorioId = texto(usuario?.laboratorioId);

  const [informes, setInformes] = useState([]);
  const [laboratorio, setLaboratorio] = useState(null);

  const [informeSeleccionado, setInformeSeleccionado] =
    useState("");

  const [busqueda, setBusqueda] = useState("");

  const [cargando, setCargando] = useState(true);
  const [generandoPDF, setGenerandoPDF] = useState(false);
  const [error, setError] = useState("");

  // ===================================================
  // CARGAR INFORMES
  // ===================================================

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");

    if (!laboratorioId) {
      setInformes([]);
      setError("No se identificó el laboratorio del usuario.");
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

      setInformeSeleccionado((actual) => {
        const existe = lista.some(
          (informe) => informe.ordenId === actual
        );

        return existe ? actual : "";
      });
    } catch (errorCarga) {
      console.error("Error al cargar informes:", errorCarga);
      setError(mensajeError(errorCarga));
      setInformes([]);
    } finally {
      setCargando(false);
    }
  }, [laboratorioId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // ===================================================
  // BUSCAR INFORMES
  // ===================================================

  const informesFiltrados = useMemo(() => {
    const termino = texto(busqueda).toLowerCase();

    if (!termino) return informes;

    return informes.filter((informe) => {
      const contenido = [
        nombrePaciente(informe.paciente),
        ciPaciente(informe.paciente),
        ...(informe.resultados || []).flatMap((resultado) => [
          resultado.analisisNombre,
          ...(resultado.parametros || []).flatMap(
            (parametro) => [
              parametro.nombreParametro,
              parametro.valor,
              parametro.unidad,
              parametro.rangoReferencia,
            ]
          ),
        ]),
      ]
        .map(texto)
        .join(" ")
        .toLowerCase();

      return contenido.includes(termino);
    });
  }, [informes, busqueda]);

  // ===================================================
  // INFORME SELECCIONADO
  // ===================================================

  const seleccionado =
    informes.find(
      (informe) =>
        informe.ordenId === informeSeleccionado
    ) || null;

  const totalAnalisis = informes.reduce(
    (total, informe) =>
      total + (informe.resultados?.length || 0),
    0
  );

  // ===================================================
  // GENERAR PDF
  // ===================================================

  const descargarPDF = async () => {
    if (!seleccionado || generandoPDF) return;

    setGenerandoPDF(true);
    setError("");

    try {
      await generarPDFResultados({
        laboratorio,
        informe: seleccionado,
      });
    } catch (errorPDF) {
      console.error("Error generando PDF:", errorPDF);

      setError(
        errorPDF?.message ||
          "No se pudo generar el PDF."
      );
    } finally {
      setGenerandoPDF(false);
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

          <h1>Informe de resultados</h1>

          <p>
            Consulta informes clínicos validados,
            revisa los resultados por parámetros
            y descarga los informes.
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

      {/* ESTADÍSTICAS */}

      <section className="ir-summary">
        <div className="ir-summary-card">
          <span>Informes finalizados</span>
          <strong>{informes.length}</strong>
        </div>

        <div className="ir-summary-card">
          <span>Análisis incluidos</span>
          <strong>{totalAnalisis}</strong>
        </div>
      </section>

      {/* BÚSQUEDA */}

      <section className="ir-panel ir-filters">
        <label htmlFor="buscar-informe">
          Buscar informe
        </label>

        <div className="ir-filter-row">
          <input
            id="buscar-informe"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Paciente, CI, análisis o parámetro"
          />

          <span className="ir-counter">
            {informesFiltrados.length} informes
          </span>
        </div>
      </section>

      {/* CONTENIDO */}

      {cargando ? (
        <div className="ir-panel ir-empty">
          Cargando informes clínicos...
        </div>
      ) : informesFiltrados.length === 0 ? (
        <div className="ir-panel ir-empty">
          {informes.length === 0
            ? "No existen informes finalizados."
            : "No se encontraron informes con esa búsqueda."}
        </div>
      ) : (
        <section className="ir-layout">
          {/* LISTA DE INFORMES */}

          <div className="ir-list">
            {informesFiltrados.map((informe) => {
              const activo =
                informeSeleccionado === informe.ordenId;

              return (
                <article
                  key={informe.ordenId}
                  className={
                    "ir-panel ir-list-card " +
                    (activo ? "ir-selected" : "")
                  }
                >
                  <div className="ir-card-top">
                    <h2>Informe clínico</h2>

                    <span className="ir-status">
                      Validado
                    </span>
                  </div>

                  <p>
                    <strong>
                      {nombrePaciente(informe.paciente)}
                    </strong>
                  </p>

                  <p>
                    <strong>CI:</strong>{" "}
                    {ciPaciente(informe.paciente)}
                  </p>

                  <p>
                    <strong>Análisis:</strong>{" "}
                    {(informe.resultados || [])
                      .map((r) => r.analisisNombre)
                      .join(", ")}
                  </p>

                  <p className="ir-muted">
                    {fechaVisible(informe.fechaValidacion)}
                  </p>

                  <button
                    type="button"
                    className="ir-btn ir-btn-primary"
                    onClick={() =>
                      setInformeSeleccionado(informe.ordenId)
                    }
                  >
                    Ver informe
                  </button>
                </article>
              );
            })}
          </div>

          {/* DETALLE */}

          <div className="ir-panel ir-detail">
            {!seleccionado ? (
              <div className="ir-empty">
                Selecciona un informe para consultar
                los resultados del paciente.
              </div>
            ) : (
              <>
                <div className="ir-detail-header">
                  <div>
                    <div className="ir-eyebrow">
                      INFORME DE LABORATORIO
                    </div>

                    <h2>Informe de resultados</h2>
                  </div>

                  <button
                    type="button"
                    className="ir-btn ir-btn-primary"
                    onClick={() => void descargarPDF()}
                    disabled={generandoPDF}
                  >
                    {generandoPDF
                      ? "Generando..."
                      : "Descargar PDF"}
                  </button>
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
                        seleccionado.paciente
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>DOCUMENTO DE IDENTIDAD</span>

                    <strong>
                      {ciPaciente(seleccionado.paciente)}
                    </strong>
                  </div>

                  <div>
                    <span>FECHA DE VALIDACIÓN</span>

                    <strong>
                      {fechaVisible(
                        seleccionado.fechaValidacion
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
                </div>

                {/* RESULTADOS */}

                <h3 style={tituloSeccion}>
                  RESULTADOS CLÍNICOS
                </h3>

                {(seleccionado.resultados || []).map(
                  (resultado, indice) => (
                    <section
                      key={resultado.id || indice}
                      className="ir-result"
                    >
                      <div className="ir-result-header">
                        <h3>
                          {indice + 1}.{" "}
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
                            {(resultado.parametros || []).length >
                            0 ? (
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

                        <p style={datoValidacion}>
                          <strong>Estado:</strong> Validado
                        </p>

                        <p style={datoValidacion}>
                          <strong>Validado por:</strong>{" "}
                          {responsableValidacion(resultado)}
                        </p>

                        <p style={datoValidacion}>
                          <strong>Fecha:</strong>{" "}
                          {fechaVisible(
                            resultado.fechaValidacion
                          )}
                        </p>

                        {texto(resultado.observaciones) && (
                          <p style={datoValidacion}>
                            <strong>Observaciones:</strong>{" "}
                            {texto(resultado.observaciones)}
                          </p>
                        )}
                      </div>
                    </section>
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