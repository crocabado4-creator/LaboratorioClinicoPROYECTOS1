import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  listarInformesFinalizados,
  obtenerLaboratorioInforme,
} from "../services/informeResultadosService";

import {
  generarPDFResultados,
} from "../services/pdfResultadosService";

import {
  obtenerPacientes,
} from "../services/pacientesService";

// =====================================================
// UTILIDADES
// =====================================================

function texto(valor) {
  if (
    valor === null ||
    valor === undefined ||
    typeof valor === "object"
  ) {
    return "";
  }

  return String(valor).trim();
}

function normalizar(valor) {
  return texto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function nombrePaciente(paciente) {
  if (!paciente) {
    return "Paciente no identificado";
  }

  const completo = texto(
    paciente.nombreCompleto
  );

  if (completo) {
    return completo;
  }

  const nombres = texto(
    paciente.nombres || paciente.nombre
  );

  const apellidos = texto(
    paciente.apellidos || paciente.apellido
  );

  return (
    `${nombres} ${apellidos}`.trim() ||
    "Paciente no identificado"
  );
}

function ciPaciente(paciente) {
  return (
    texto(
      paciente?.ci ||
      paciente?.carnet ||
      paciente?.carnetIdentidad
    ) || "No registrado"
  );
}

function fechaVisible(valor) {
  if (!valor) {
    return "Sin fecha";
  }

  try {
    let fecha;

    if (typeof valor.toDate === "function") {
      fecha = valor.toDate();
    } else if (
      typeof valor.seconds === "number"
    ) {
      fecha = new Date(valor.seconds * 1000);
    } else {
      fecha = new Date(valor);
    }

    return Number.isNaN(fecha.getTime())
      ? "Sin fecha"
      : fecha.toLocaleString("es-BO");
  } catch {
    return "Sin fecha";
  }
}

function referenciaVisible(valor) {
  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return "-";
  }

  if (
    typeof valor === "string" ||
    typeof valor === "number"
  ) {
    return String(valor);
  }

  if (typeof valor === "object") {
    const descripcion =
      texto(valor.textoReferencia) ||
      texto(valor.texto) ||
      texto(valor.descripcion);

    if (descripcion) {
      return descripcion;
    }

    const min =
      valor.minimo ??
      valor.min ??
      valor.valorMinimo;

    const max =
      valor.maximo ??
      valor.max ??
      valor.valorMaximo;

    if (
      min !== undefined &&
      max !== undefined
    ) {
      return `${min} - ${max}`;
    }
  }

  return "-";
}

function mensajeError(error) {
  if (error?.code === "permission-denied") {
    return (
      "Firestore rechazó la consulta. " +
      "Verifica los permisos del Bioquímico."
    );
  }

  return (
    error?.message ||
    "No se pudo cargar el historial."
  );
}

// =====================================================
// ESTILOS
// =====================================================

const ESTILOS = `
  .hr-page,
  .hr-page * {
    box-sizing: border-box;
  }

  .hr-page {
    width: 100%;
    min-height: 100vh;
    padding: 28px;
    background: #f5f8fc;

    color: #19385f;
    font-family:
      Inter,
      "Segoe UI",
      Arial,
      sans-serif;
  }

  .hr-container {
    max-width: 1450px;
    margin: 0 auto;
  }

  .hr-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 20px;

    padding: 28px 30px;
    margin-bottom: 22px;

    border-radius: 18px;
    background: linear-gradient(
      120deg,
      #19385f,
      #2563eb
    );

    color: white;
  }

  .hr-eyebrow {
    display: block;
    margin-bottom: 10px;

    font-size: 11px;
    font-weight: 850;
    letter-spacing: 1.3px;
    opacity: 0.9;
  }

  .hr-header h1 {
    margin: 0 0 10px;
    font-size: 27px;
    font-weight: 900;
  }

  .hr-header p {
    margin: 0;
    font-size: 13px;
    line-height: 1.8;
    opacity: 0.9;
  }

  .hr-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .hr-btn {
    border: none;
    border-radius: 10px;

    padding: 11px 16px;

    font-size: 12px;
    font-weight: 850;

    cursor: pointer;
  }

  .hr-btn-primary {
    color: white;
    background: #2563eb;
  }

  .hr-btn-primary:hover {
    background: #1d4ed8;
  }

  .hr-btn-light {
    color: #19385f;
    background: #e9eff8;
  }

  .hr-btn-white {
    color: #19385f;
    background: white;
  }

  .hr-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .hr-alert {
    padding: 15px;
    margin-bottom: 20px;

    background: #fef2f2;
    color: #b91c1c;

    border: 1px solid #fecaca;
    border-radius: 12px;
  }

  .hr-filters {
    display: grid;
    grid-template-columns:
      repeat(2, minmax(0, 1fr));

    gap: 20px;

    padding: 22px;
    margin-bottom: 20px;

    background: white;

    border: 1px solid #e2e8f0;
    border-radius: 16px;
  }

  .hr-field {
    position: relative;
    min-width: 0;
  }

  .hr-field label {
    display: block;
    margin-bottom: 9px;

    color: #19385f;
    font-size: 12px;
    font-weight: 850;
  }

  .hr-input {
    width: 100%;
    min-height: 45px;

    padding: 11px 14px;

    border: 1px solid #dbe4ef;
    border-radius: 10px;

    background: #f8fafc;
    color: #19385f;

    font-size: 13px;
  }

  .hr-input:focus {
    outline: none;
    border-color: #60a5fa;
    box-shadow:
      0 0 0 3px rgba(37,99,235,0.08);
  }

  .hr-help {
    display: block;
    margin-top: 8px;

    color: #94a3b8;
    font-size: 11px;
  }

  .hr-dropdown {
    position: absolute;
    z-index: 50;

    top: 75px;
    left: 0;
    right: 0;

    max-height: 280px;
    overflow-y: auto;

    background: white;

    border: 1px solid #dbe4ef;
    border-radius: 10px;

    box-shadow:
      0 15px 35px rgba(25,56,95,0.14);

    padding: 6px;
  }

  .hr-patient-option {
    display: block;
    width: 100%;

    padding: 12px;
    margin: 0;

    border: none;
    border-radius: 8px;

    text-align: left;
    background: white;
    cursor: pointer;
  }

  .hr-patient-option:hover {
    background: #eff6ff;
  }

  .hr-patient-option strong {
    display: block;
    font-size: 12px;
    color: #19385f;
  }

  .hr-patient-option small {
    display: block;
    margin-top: 5px;
    font-size: 11px;
    color: #64748b;
  }

  .hr-selected-patient {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;

    padding: 15px 18px;
    margin-bottom: 20px;

    background: #eff6ff;

    border: 1px solid #bfdbfe;
    border-radius: 12px;
  }

  .hr-selected-patient strong {
    display: block;
    font-size: 13px;
  }

  .hr-selected-patient span {
    display: block;
    margin-top: 5px;
    color: #64748b;
    font-size: 11px;
  }

  .hr-summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;

    margin-bottom: 18px;
  }

  .hr-summary h2 {
    margin: 0;
    font-size: 19px;
    font-weight: 900;
  }

  .hr-count {
    padding: 9px 13px;

    border-radius: 10px;
    background: #dbeafe;
    color: #1d4ed8;

    font-size: 11px;
    font-weight: 850;
  }

  .hr-layout {
    display: grid;
    grid-template-columns:
      minmax(290px, 0.85fr)
      minmax(0, 1.5fr);

    gap: 20px;
    align-items: start;
  }

  .hr-list {
    display: flex;
    flex-direction: column;
    gap: 12px;

    max-height: 780px;
    overflow-y: auto;
  }

  .hr-card {
    padding: 18px;

    background: white;

    border: 1px solid #e2e8f0;
    border-radius: 14px;

    transition:
      border-color 0.2s,
      box-shadow 0.2s;
  }

  .hr-card:hover {
    border-color: #93c5fd;
  }

  .hr-card.active {
    border-color: #2563eb;
    box-shadow:
      0 5px 20px rgba(37,99,235,0.08);
  }

  .hr-card-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;

    margin-bottom: 12px;
  }

  .hr-card h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 900;
  }

  .hr-card p {
    margin: 8px 0;
    font-size: 12px;
    line-height: 1.7;
    color: #64748b;
  }

  .hr-card-date {
    font-size: 11px !important;
    color: #94a3b8 !important;
  }

  .hr-status {
    display: inline-block;

    padding: 7px 10px;

    color: #15803d;
    background: #dcfce7;

    border-radius: 20px;

    font-size: 10px;
    font-weight: 850;
  }

  .hr-detail {
    min-width: 0;

    padding: 24px;

    background: white;

    border: 1px solid #e2e8f0;
    border-radius: 17px;
  }

  .hr-detail-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;
    flex-wrap: wrap;

    margin-bottom: 22px;
  }

  .hr-detail-header h2 {
    margin: 8px 0 0;
    font-size: 21px;
    font-weight: 900;
  }

  .hr-patient-grid {
    display: grid;
    grid-template-columns:
      repeat(3, minmax(0, 1fr));

    gap: 12px;
    margin-bottom: 24px;
  }

  .hr-patient-data {
    padding: 13px;

    background: #f1f5f9;
    border-radius: 10px;
  }

  .hr-patient-data span {
    display: block;
    margin-bottom: 7px;

    color: #64748b;
    font-size: 10px;
    font-weight: 800;
  }

  .hr-patient-data strong {
    display: block;

    color: #19385f;
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  .hr-section-title {
    display: flex;
    align-items: center;
    gap: 10px;

    margin: 24px 0 16px;

    color: #2563eb;

    font-size: 14px;
    font-weight: 900;
  }

  .hr-section-title::before {
    content: "";
    width: 5px;
    height: 22px;

    border-radius: 3px;
    background: #2563eb;
  }

  .hr-result {
    margin-bottom: 20px;

    border: 1px solid #dbe4ef;
    border-radius: 12px;

    overflow: hidden;
  }

  .hr-result-heading {
    display: flex;
    align-items: center;
    gap: 12px;

    padding: 13px;

    background: #eaf1ff;
  }

  .hr-number {
    display: grid;
    place-items: center;

    width: 35px;
    height: 35px;

    border-radius: 9px;

    background: #2563eb;
    color: white;

    font-size: 12px;
    font-weight: 900;
  }

  .hr-result-heading h3 {
    margin: 0;
    color: #2563eb;
    font-size: 14px;
    font-weight: 900;
  }

  .hr-table-scroll {
    width: 100%;
    overflow-x: auto;
  }

  .hr-table {
    width: 100%;
    min-width: 600px;
    border-collapse: collapse;
  }

  .hr-table th {
    padding: 12px 10px;

    background: #2563eb;
    color: white;

    font-size: 10px;
    font-weight: 800;
    text-align: left;
  }

  .hr-table td {
    padding: 12px 10px;

    border-bottom: 1px solid #e2e8f0;

    color: #19385f;
    font-size: 11px;
  }

  .hr-table tbody tr:nth-child(odd) {
    background: #f8fafc;
  }

  .hr-validation {
    margin: 15px;
    padding: 15px;

    border-radius: 11px;
    background: #dcfce7;
  }

  .hr-validation strong {
    display: block;

    margin-bottom: 9px;

    color: #16a34a;
    font-size: 11px;
  }

  .hr-validation p {
    margin: 6px 0;
    color: #19385f;
    font-size: 11px;
  }

  .hr-empty {
    padding: 45px 25px;

    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 15px;

    text-align: center;
    color: #64748b;

    font-size: 13px;
    line-height: 1.8;
  }

  .hr-empty-icon {
    display: block;
    margin-bottom: 15px;
    font-size: 35px;
  }

  @media (max-width: 1000px) {
    .hr-layout {
      grid-template-columns: 1fr;
    }

    .hr-list {
      max-height: 400px;
    }
  }

  @media (max-width: 700px) {
    .hr-page {
      padding: 15px;
    }

    .hr-header {
      padding: 24px 18px;
    }

    .hr-header h1 {
      font-size: 23px;
    }

    .hr-filters {
      grid-template-columns: 1fr;
      padding: 16px;
    }

    .hr-detail {
      padding: 15px;
    }

    .hr-patient-grid {
      grid-template-columns: 1fr;
    }

    .hr-actions {
      width: 100%;
    }

    .hr-actions .hr-btn {
      flex: 1;
    }
  }
`;

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function HistorialResultados({
  usuario,
  onVolver,
}) {
  const laboratorioId = texto(
    usuario?.laboratorioId
  );

  const [informes, setInformes] = useState([]);
  const [pacientes, setPacientes] = useState([]);

  const [laboratorio, setLaboratorio] =
    useState(null);

  const [pacienteId, setPacienteId] =
    useState("");

  const [
    busquedaPaciente,
    setBusquedaPaciente,
  ] = useState("");

  const [
    mostrarPacientes,
    setMostrarPacientes,
  ] = useState(false);

  const [
    busquedaHistorial,
    setBusquedaHistorial,
  ] = useState("");

  const [
    ordenSeleccionada,
    setOrdenSeleccionada,
  ] = useState("");

  const [cargando, setCargando] =
    useState(true);

  const [
    generandoPDF,
    setGenerandoPDF,
  ] = useState(false);

  const [error, setError] = useState("");

  // ===================================================
  // CARGAR DATOS
  // ===================================================

  const cargar = useCallback(async () => {
    if (!laboratorioId) {
      setError(
        "No se identificó el laboratorio."
      );

      setCargando(false);
      return;
    }

    setCargando(true);
    setError("");

    try {
      const [
        listaInformes,
        listaPacientes,
        datosLaboratorio,
      ] = await Promise.all([
        listarInformesFinalizados(
          laboratorioId
        ),

        obtenerPacientes(
          laboratorioId
        ),

        obtenerLaboratorioInforme(
          laboratorioId
        ),
      ]);

      setInformes(
        Array.isArray(listaInformes)
          ? listaInformes
          : []
      );

      setPacientes(
        Array.isArray(listaPacientes)
          ? listaPacientes
          : []
      );

      setLaboratorio(datosLaboratorio);
    } catch (e) {
      console.error(
        "Error cargando historial:",
        e
      );

      setError(mensajeError(e));

      setInformes([]);
      setPacientes([]);
    } finally {
      setCargando(false);
    }
  }, [laboratorioId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // ===================================================
  // BUSCAR PACIENTES
  // ===================================================

  const pacientesFiltrados = useMemo(() => {
    const termino = normalizar(
      busquedaPaciente
    );

    return pacientes.filter((paciente) => {
      if (!termino) {
        return true;
      }

      const contenido = [
        nombrePaciente(paciente),
        ciPaciente(paciente),
        paciente.telefono,
      ].join(" ");

      return normalizar(
        contenido
      ).includes(termino);
    });
  }, [
    pacientes,
    busquedaPaciente,
  ]);

  // ===================================================
  // PACIENTE SELECCIONADO
  // ===================================================

  const pacienteSeleccionado = useMemo(() => {
    return (
      pacientes.find(
        (paciente) =>
          paciente.id === pacienteId
      ) || null
    );
  }, [
    pacientes,
    pacienteId,
  ]);

  // ===================================================
  // FILTRAR HISTORIAL
  // ===================================================

  const historial = useMemo(() => {
    const termino = normalizar(
      busquedaHistorial
    );

    return informes.filter((informe) => {
      if (
        pacienteId &&
        informe.pacienteId !== pacienteId
      ) {
        return false;
      }

      if (!termino) {
        return true;
      }

      const paciente =
        pacientes.find(
          (item) =>
            item.id === informe.pacienteId
        ) || informe.paciente;

      const contenido = [
        nombrePaciente(paciente),
        ciPaciente(paciente),

        fechaVisible(
          informe.fechaValidacion
        ),

        ...(informe.resultados || [])
          .flatMap((resultado) => [
            resultado.analisisNombre,

            ...(resultado.parametros || [])
              .flatMap((parametro) => [
                parametro.nombreParametro,
                parametro.valor,
                parametro.unidad,
                referenciaVisible(
                  parametro.rangoReferencia
                ),
                parametro.observacion,
              ]),
          ]),
      ].join(" ");

      return normalizar(
        contenido
      ).includes(termino);
    });
  }, [
    informes,
    pacientes,
    pacienteId,
    busquedaHistorial,
  ]);

  // ===================================================
  // INFORME SELECCIONADO
  // ===================================================

  const informeSeleccionado = useMemo(() => {
    return historial.find(
      (informe) =>
        informe.ordenId ===
        ordenSeleccionada
    ) || null;
  }, [
    historial,
    ordenSeleccionada,
  ]);

  // ===================================================
  // PACIENTE DEL INFORME
  // ===================================================

  const pacienteDeInforme = (informe) => {
    return (
      pacientes.find(
        (paciente) =>
          paciente.id === informe.pacienteId
      ) ||
      informe.paciente ||
      null
    );
  };

  // ===================================================
  // SELECCIONAR PACIENTE
  // ===================================================

  const seleccionarPaciente = (paciente) => {
    setPacienteId(paciente.id);

    setBusquedaPaciente(
      nombrePaciente(paciente)
    );

    setMostrarPacientes(false);
    setOrdenSeleccionada("");
  };

  // ===================================================
  // LIMPIAR PACIENTE
  // ===================================================

  const limpiarPaciente = () => {
    setPacienteId("");
    setBusquedaPaciente("");
    setMostrarPacientes(false);
    setOrdenSeleccionada("");
  };

  // ===================================================
  // GENERAR PDF
  // ===================================================

  const descargarPDF = async () => {
    if (
      !informeSeleccionado ||
      generandoPDF
    ) {
      return;
    }

    setGenerandoPDF(true);
    setError("");

    try {
      await generarPDFResultados({
        laboratorio,

        informe: {
          ...informeSeleccionado,

          paciente: pacienteDeInforme(
            informeSeleccionado
          ),
        },
      });
    } catch (e) {
      console.error(
        "Error al generar PDF:",
        e
      );

      setError(mensajeError(e));
    } finally {
      setGenerandoPDF(false);
    }
  };

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <main className="hr-page">
      <style>{ESTILOS}</style>

      <div className="hr-container">
        {/* ENCABEZADO */}

        <header className="hr-header">
          <div>
            <span className="hr-eyebrow">
              RESULTADOS CLÍNICOS
            </span>

            <h1>
              Historial de resultados
            </h1>

            <p>
              Consulta informes clínicos validados,
              busca pacientes y descarga resultados.
            </p>
          </div>

          <div className="hr-actions">
            <button
              type="button"
              className="hr-btn hr-btn-white"
              onClick={() => {
                void cargar();
              }}
              disabled={cargando}
            >
              {cargando
                ? "Actualizando..."
                : "Actualizar"}
            </button>

            {typeof onVolver === "function" && (
              <button
                type="button"
                className="hr-btn hr-btn-white"
                onClick={onVolver}
              >
                ← Volver
              </button>
            )}
          </div>
        </header>

        {/* ERROR */}

        {error && (
          <div
            className="hr-alert"
            role="alert"
          >
            {error}
          </div>
        )}

        {/* FILTROS */}

        <section className="hr-filters">
          {/* PACIENTE */}

          <div className="hr-field">
            <label htmlFor="hr-paciente">
              Buscar paciente
            </label>

            <input
              id="hr-paciente"
              className="hr-input"
              type="search"
              value={busquedaPaciente}
              placeholder="Nombre, apellido o CI"
              autoComplete="off"
              onFocus={() => {
                setMostrarPacientes(true);
              }}
              onChange={(evento) => {
                setBusquedaPaciente(
                  evento.target.value
                );

                setPacienteId("");
                setOrdenSeleccionada("");
                setMostrarPacientes(true);
              }}
              onKeyDown={(evento) => {
                if (evento.key === "Escape") {
                  setMostrarPacientes(false);
                }
              }}
            />

            {mostrarPacientes && (
              <div className="hr-dropdown">
                {pacientesFiltrados.length ? (
                  pacientesFiltrados.map(
                    (paciente) => (
                      <button
                        key={paciente.id}
                        type="button"
                        className="hr-patient-option"
                        onClick={() => {
                          seleccionarPaciente(
                            paciente
                          );
                        }}
                      >
                        <strong>
                          {nombrePaciente(
                            paciente
                          )}
                        </strong>

                        <small>
                          CI:{" "}
                          {ciPaciente(
                            paciente
                          )}
                        </small>
                      </button>
                    )
                  )
                ) : (
                  <div
                    style={{
                      padding: 15,
                      color: "#64748b",
                    }}
                  >
                    No se encontraron pacientes.
                  </div>
                )}
              </div>
            )}

            <small className="hr-help">
              {pacientes.length} pacientes
              registrados.
            </small>
          </div>

          {/* BUSCAR HISTORIAL */}

          <div className="hr-field">
            <label htmlFor="hr-historial">
              Buscar en el historial
            </label>

            <input
              id="hr-historial"
              className="hr-input"
              type="search"
              value={busquedaHistorial}
              placeholder="Buscar análisis, CI, parámetro, resultado o fecha"
              onFocus={() => {
                setMostrarPacientes(false);
              }}
              onChange={(evento) => {
                setBusquedaHistorial(
                  evento.target.value
                );

                setOrdenSeleccionada("");
              }}
            />

            <small className="hr-help">
              Busca dentro de los informes
              clínicos finalizados.
            </small>
          </div>
        </section>

        {/* PACIENTE FILTRADO */}

        {pacienteSeleccionado && (
          <section className="hr-selected-patient">
            <div>
              <strong>
                {nombrePaciente(
                  pacienteSeleccionado
                )}
              </strong>

              <span>
                CI:{" "}
                {ciPaciente(
                  pacienteSeleccionado
                )}
              </span>
            </div>

            <button
              type="button"
              className="hr-btn hr-btn-light"
              onClick={limpiarPaciente}
            >
              × Quitar filtro
            </button>
          </section>
        )}

        {/* RESUMEN */}

        <div className="hr-summary">
          <h2>
            Informes clínicos
          </h2>

          <span className="hr-count">
            {historial.length} informes
          </span>
        </div>

        {/* CARGANDO */}

        {cargando ? (
          <div className="hr-empty">
            <span className="hr-empty-icon">
              ⏳
            </span>

            Cargando historial de resultados...
          </div>
        ) : historial.length === 0 ? (
          <div className="hr-empty">
            <span className="hr-empty-icon">
              🔬
            </span>

            {pacienteSeleccionado
              ? "Este paciente no tiene informes finalizados para los filtros actuales."
              : "No se encontraron informes clínicos."}
          </div>
        ) : (
          <section className="hr-layout">
            {/* LISTA DE INFORMES */}

            <div className="hr-list">
              {historial.map(
                (informe, indice) => {
                  const paciente =
                    pacienteDeInforme(
                      informe
                    );

                  const activo =
                    ordenSeleccionada ===
                    informe.ordenId;

                  return (
                    <article
                      key={
                        informe.ordenId ||
                        indice
                      }
                      className={
                        `hr-card ${
                          activo
                            ? "active"
                            : ""
                        }`
                      }
                    >
                      <div className="hr-card-top">
                        <h3>
                          Informe clínico
                        </h3>

                        <span className="hr-status">
                          Validado
                        </span>
                      </div>

                      <p>
                        <strong>
                          {nombrePaciente(
                            paciente
                          )}
                        </strong>
                      </p>

                      <p>
                        {(informe.resultados || [])
                          .map(
                            (resultado) =>
                              resultado.analisisNombre
                          )
                          .join(", ") ||
                          "Análisis clínico"}
                      </p>

                      <p className="hr-card-date">
                        Fecha:{" "}
                        {fechaVisible(
                          informe.fechaValidacion
                        )}
                      </p>

                      <button
                        type="button"
                        className="hr-btn hr-btn-primary"
                        onClick={() => {
                          setOrdenSeleccionada(
                            informe.ordenId
                          );
                        }}
                      >
                        Ver informe
                      </button>
                    </article>
                  );
                }
              )}
            </div>

            {/* DETALLE */}

            <div className="hr-detail">
              {!informeSeleccionado ? (
                <div className="hr-empty">
                  <span className="hr-empty-icon">
                    📄
                  </span>

                  Selecciona un informe para
                  consultar sus resultados.
                </div>
              ) : (
                <>
                  {/* ENCABEZADO */}

                  <div className="hr-detail-header">
                    <div>
                      <span
                        className="hr-eyebrow"
                        style={{
                          color: "#2563eb",
                        }}
                      >
                        INFORME DE LABORATORIO
                      </span>

                      <h2>
                        Informe de resultados
                      </h2>
                    </div>

                    <button
                      type="button"
                      className="hr-btn hr-btn-primary"
                      onClick={() => {
                        void descargarPDF();
                      }}
                      disabled={generandoPDF}
                    >
                      {generandoPDF
                        ? "Generando..."
                        : "Descargar PDF"}
                    </button>
                  </div>

                  {/* INFORMACIÓN DEL PACIENTE */}

                  <h3 className="hr-section-title">
                    INFORMACIÓN DEL PACIENTE
                  </h3>

                  <div className="hr-patient-grid">
                    <div className="hr-patient-data">
                      <span>PACIENTE</span>

                      <strong>
                        {nombrePaciente(
                          pacienteDeInforme(
                            informeSeleccionado
                          )
                        )}
                      </strong>
                    </div>

                    <div className="hr-patient-data">
                      <span>
                        DOCUMENTO DE IDENTIDAD
                      </span>

                      <strong>
                        {ciPaciente(
                          pacienteDeInforme(
                            informeSeleccionado
                          )
                        )}
                      </strong>
                    </div>

                    <div className="hr-patient-data">
                      <span>
                        FECHA DE VALIDACIÓN
                      </span>

                      <strong>
                        {fechaVisible(
                          informeSeleccionado
                            .fechaValidacion
                        )}
                      </strong>
                    </div>
                  </div>

                  {/* RESULTADOS */}

                  <h3 className="hr-section-title">
                    RESULTADOS DE LOS ANÁLISIS
                  </h3>

                  {(
                    informeSeleccionado.resultados ||
                    []
                  ).map(
                    (
                      resultado,
                      indiceResultado
                    ) => (
                      <section
                        className="hr-result"
                        key={
                          resultado.id ||
                          indiceResultado
                        }
                      >
                        <div className="hr-result-heading">
                          <span className="hr-number">
                            {String(
                              indiceResultado + 1
                            ).padStart(2, "0")}
                          </span>

                          <h3>
                            {texto(
                              resultado.analisisNombre
                            ) ||
                              "Análisis clínico"}
                          </h3>
                        </div>

                        <div className="hr-table-scroll">
                          <table className="hr-table">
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
                              {(
                                resultado.parametros ||
                                []
                              ).map(
                                (
                                  parametro,
                                  indice
                                ) => (
                                  <tr
                                    key={
                                      parametro.parametroId ||
                                      indice
                                    }
                                  >
                                    <td>
                                      {texto(
                                        parametro.nombreParametro
                                      ) || "-"}
                                    </td>

                                    <td>
                                      <strong>
                                        {texto(
                                          parametro.valor
                                        ) || "-"}
                                      </strong>
                                    </td>

                                    <td>
                                      {texto(
                                        parametro.unidad
                                      ) || "-"}
                                    </td>

                                    <td>
                                      {referenciaVisible(
                                        parametro.rangoReferencia
                                      )}
                                    </td>

                                    <td>
                                      {texto(
                                        parametro.observacion
                                      ) || "-"}
                                    </td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>

                        {/* VALIDACIÓN */}

                        <div className="hr-validation">
                          <strong>
                            RESULTADO VALIDADO
                          </strong>

                          <p>
                            Validado por:{" "}
                            {texto(
                              resultado.validadoPorNombre ||
                              resultado.nombreValidador
                            ) || "No registrado"}
                          </p>

                          <p>
                            Fecha:{" "}
                            {fechaVisible(
                              resultado.fechaValidacion
                            )}
                          </p>
                        </div>
                      </section>
                    )
                  )}
                </>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}