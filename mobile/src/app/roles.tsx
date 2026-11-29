import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { useRouter } from "expo-router";

import { onAuthStateChanged } from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  getDocs,
} from "firebase/firestore";

import { auth, db } from "../firebase/firebase";

import {
  actualizarRolUsuario,
  nombreRol,
  obtenerRolesAsignables,
  obtenerUsuariosLaboratorio,
  type RolSistema,
  type UsuarioRol,
} from "../services/rolesService";

// =====================================================
// TIPOS
// =====================================================

type RolActual =
  | "super_admin"
  | "administrador"
  | "recepcionista"
  | "bioquimico"
  | "";

type UsuarioActual = {
  id: string;
  nombre: string;
  apellido: string;
  rol: RolActual;
  laboratorioId: string;
  activo: boolean;
};

type FiltroRol =
  | "todos"
  | "recepcionista"
  | "bioquimico";

type FiltroEstado =
  | "todos"
  | "activo"
  | "inactivo";

type EstadisticaProps = {
  titulo: string;
  valor: number;
  icono: string;
  fondo: string;
};

type FiltroChipProps = {
  texto: string;
  activo: boolean;
  onPress: () => void;
};

type DetalleProps = {
  titulo: string;
  valor: string;
};

// =====================================================
// COLORES
// =====================================================

const COLORES = {
  fondo: "#F1F5F9",
  blanco: "#FFFFFF",
  principal: "#312E81",
  azul: "#4F46E5",
  azulClaro: "#EEF2FF",
  texto: "#0F172A",
  gris: "#64748B",
  borde: "#E2E8F0",
  verde: "#15803D",
  verdeClaro: "#DCFCE7",
  rojo: "#B91C1C",
  rojoClaro: "#FEE2E2",
};

// =====================================================
// UTILIDADES
// =====================================================

function limpiarTexto(valor: unknown): string {
  if (valor === null || valor === undefined) {
    return "";
  }

  if (typeof valor === "object") {
    return "";
  }

  return String(valor).trim();
}

function normalizarTexto(valor: unknown): string {
  return limpiarTexto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizarRol(valor: unknown): RolActual {
  const rol = normalizarTexto(valor);

  if (
    rol === "super_admin" ||
    rol === "superadmin" ||
    rol === "super_administrador"
  ) {
    return "super_admin";
  }

  if (rol === "administrador") {
    return "administrador";
  }

  if (rol === "recepcionista") {
    return "recepcionista";
  }

  if (rol === "bioquimico") {
    return "bioquimico";
  }

  return "";
}

function mostrarNombreRol(rol: string): string {
  const normalizado = normalizarRol(rol);

  if (normalizado === "super_admin") {
    return "Superadministrador";
  }

  if (normalizado === "administrador") {
    return "Administrador";
  }

  if (normalizado === "recepcionista") {
    return "Recepcionista";
  }

  if (normalizado === "bioquimico") {
    return "Bioquímico";
  }

  return nombreRol(rol);
}

function nombreCompleto(
  usuario: Pick<UsuarioRol, "nombre" | "apellido">
): string {
  return [
    limpiarTexto(usuario.nombre),
    limpiarTexto(usuario.apellido),
  ]
    .filter(Boolean)
    .join(" ") || "Usuario sin nombre";
}

function mensajeError(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "code" in error
  ) {
    if (error.code === "permission-denied") {
      return (
        "Firestore rechazó la consulta. " +
        "Verifica los permisos de lectura " +
        "para tu rol."
      );
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Ocurrió un error inesperado.";
}

function mostrarMensaje(
  titulo: string,
  mensaje: string
): void {
  if (
    Platform.OS === "web" &&
    typeof window !== "undefined"
  ) {
    window.alert(`${titulo}\n\n${mensaje}`);
  } else {
    Alert.alert(titulo, mensaje);
  }
}

// =====================================================
// CONSULTAR ROLES PARA SUPERADMINISTRADOR
// =====================================================

async function obtenerRolesSistema(): Promise<RolSistema[]> {
  const snapshot = await getDocs(
    collection(db, "roles")
  );

  const resultado: RolSistema[] = snapshot.docs.map(
    (documento) => {
      const datos = documento.data();

      const permisos = Array.isArray(datos.permisos)
        ? datos.permisos.filter(
            (permiso: unknown): permiso is string =>
              typeof permiso === "string"
          )
        : [];

      return {
        id: documento.id,

        nombre:
          limpiarTexto(datos.nombre) ||
          mostrarNombreRol(documento.id),

        descripcion:
          limpiarTexto(datos.descripcion),

        permisos,

        activo: datos.activo === true,
      };
    }
  );

  return resultado.sort((a, b) =>
    a.nombre.localeCompare(b.nombre, "es")
  );
}

// =====================================================
// COMPONENTE ESTADÍSTICA
// =====================================================

function Estadistica({
  titulo,
  valor,
  icono,
  fondo,
}: EstadisticaProps) {
  return (
    <View style={styles.statCard}>
      <View
        style={[
          styles.statIcon,
          { backgroundColor: fondo },
        ]}
      >
        <Text style={styles.statEmoji}>
          {icono}
        </Text>
      </View>

      <Text style={styles.statValue}>
        {valor}
      </Text>

      <Text style={styles.statTitle}>
        {titulo}
      </Text>
    </View>
  );
}

// =====================================================
// COMPONENTE FILTRO
// =====================================================

function FiltroChip({
  texto,
  activo,
  onPress,
}: FiltroChipProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        activo && styles.chipActive,
      ]}
    >
      <Text
        style={[
          styles.chipText,
          activo && styles.chipTextActive,
        ]}
      >
        {texto}
      </Text>
    </Pressable>
  );
}

// =====================================================
// COMPONENTE DETALLE
// =====================================================

function Detalle({
  titulo,
  valor,
}: DetalleProps) {
  return (
    <View style={styles.detailItem}>
      <Text style={styles.detailLabel}>
        {titulo}
      </Text>

      <Text style={styles.detailValue}>
        {valor || "No registrado"}
      </Text>
    </View>
  );
}

// =====================================================
// COMPONENTE ROL DEL SISTEMA
// =====================================================

function TarjetaRol({
  rol,
}: {
  rol: RolSistema;
}) {
  const [mostrarPermisos, setMostrarPermisos] =
    useState(false);

  return (
    <View style={styles.userCard}>
      <View style={styles.userTop}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            🛡️
          </Text>
        </View>

        <View style={styles.userData}>
          <Text style={styles.userName}>
            {rol.nombre}
          </Text>

          <Text style={styles.userEmail}>
            {rol.descripcion ||
              "Rol registrado en el sistema"}
          </Text>

          <View style={styles.badges}>
            <View
              style={[
                styles.statusBadge,
                rol.activo
                  ? styles.statusActive
                  : styles.statusInactive,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  rol.activo
                    ? styles.statusActiveText
                    : styles.statusInactiveText,
                ]}
              >
                {rol.activo ? "Activo" : "Inactivo"}
              </Text>
            </View>

            <View style={styles.roleBadge}>
              <Text style={styles.roleRecepcionistaText}>
                {rol.permisos.length} permisos
              </Text>
            </View>
          </View>
        </View>
      </View>

      <Pressable
        style={[
          styles.actionButton,
          styles.detailButton,
          { marginTop: 14 },
        ]}
        onPress={() =>
          setMostrarPermisos(!mostrarPermisos)
        }
      >
        <Text style={styles.detailButtonText}>
          {mostrarPermisos
            ? "Ocultar permisos"
            : "Ver permisos"}
        </Text>
      </Pressable>

      {mostrarPermisos && (
        <View style={styles.permissionsContainer}>
          {rol.permisos.length === 0 ? (
            <Text style={styles.noPermissions}>
              No existen permisos registrados.
            </Text>
          ) : (
            rol.permisos.map((permiso, indice) => (
              <View
                key={`${permiso}-${indice}`}
                style={styles.permissionItem}
              >
                <Text style={styles.permissionIcon}>
                  ✓
                </Text>

                <Text style={styles.permissionText}>
                  {permiso}
                </Text>
              </View>
            ))
          )}
        </View>
      )}
    </View>
  );
}

// =====================================================
// PANTALLA PRINCIPAL
// =====================================================

export default function RolesScreen() {
  const router = useRouter();

  const { width } = useWindowDimensions();

  // ===================================================
  // SESIÓN
  // ===================================================

  const [usuarioActual, setUsuarioActual] =
    useState<UsuarioActual | null>(null);

  const [verificandoSesion, setVerificandoSesion] =
    useState(true);

  // ===================================================
  // DATOS
  // ===================================================

  const [usuarios, setUsuarios] =
    useState<UsuarioRol[]>([]);

  const [roles, setRoles] =
    useState<RolSistema[]>([]);

  const [cargando, setCargando] =
    useState(true);

  const [actualizando, setActualizando] =
    useState(false);

  const [refrescando, setRefrescando] =
    useState(false);

  const [error, setError] = useState("");

  // ===================================================
  // BUSCADOR Y FILTROS
  // ===================================================

  const [busqueda, setBusqueda] = useState("");

  const [filtroRol, setFiltroRol] =
    useState<FiltroRol>("todos");

  const [filtroEstado, setFiltroEstado] =
    useState<FiltroEstado>("todos");

  const [mostrarFiltros, setMostrarFiltros] =
    useState(false);

  // ===================================================
  // MODALES
  // ===================================================

  const [usuarioDetalle, setUsuarioDetalle] =
    useState<UsuarioRol | null>(null);

  const [usuarioEditar, setUsuarioEditar] =
    useState<UsuarioRol | null>(null);

  const [rolSeleccionado, setRolSeleccionado] =
    useState("");

  // ===================================================
  // IDENTIFICAR USUARIO
  // ===================================================

  useEffect(() => {
    let activo = true;

    const cancelar = onAuthStateChanged(
      auth,
      async (usuarioFirebase) => {
        if (!activo) {
          return;
        }

        setVerificandoSesion(true);
        setError("");

        if (!usuarioFirebase) {
          setUsuarioActual(null);
          setVerificandoSesion(false);
          return;
        }

        try {
          const usuarioSnapshot = await getDoc(
            doc(
              db,
              "usuarios",
              usuarioFirebase.uid
            )
          );

          if (!usuarioSnapshot.exists()) {
            throw new Error(
              "No se encontró tu cuenta en el sistema."
            );
          }

          const datos = usuarioSnapshot.data();

          const usuario: UsuarioActual = {
            id: usuarioSnapshot.id,

            nombre: limpiarTexto(datos.nombre),

            apellido: limpiarTexto(datos.apellido),

            rol: normalizarRol(datos.rol),

            laboratorioId:
              limpiarTexto(datos.laboratorioId),

            activo: datos.activo === true,
          };

          if (activo) {
            setUsuarioActual(usuario);
          }
        } catch (e: unknown) {
          if (activo) {
            setUsuarioActual(null);
            setError(mensajeError(e));
          }
        } finally {
          if (activo) {
            setVerificandoSesion(false);
          }
        }
      }
    );

    return () => {
      activo = false;
      cancelar();
    };
  }, []);

  // ===================================================
  // IDENTIFICAR ROL
  // ===================================================

  const esSuperAdmin =
    usuarioActual?.rol === "super_admin";

  const esAdministrador =
    usuarioActual?.rol === "administrador";

  const accesoPermitido =
    usuarioActual?.activo === true &&
    (esSuperAdmin || esAdministrador);

  // ===================================================
  // CARGAR DATOS
  // ===================================================

  const cargarDatos = useCallback(
    async (mostrarCarga = true): Promise<void> => {
      if (!usuarioActual || !accesoPermitido) {
        setCargando(false);
        return;
      }

      try {
        if (mostrarCarga) {
          setCargando(true);
        }

        setError("");

        // =============================================
        // SUPERADMINISTRADOR
        // =============================================
        //
        // Consulta los roles del sistema.
        // No llama a las funciones exclusivas
        // del Administrador del Laboratorio.
        //
        // =============================================

        if (usuarioActual.rol === "super_admin") {
          const listaRoles =
            await obtenerRolesSistema();

          setRoles(listaRoles);
          setUsuarios([]);

          return;
        }

        // =============================================
        // ADMINISTRADOR
        // =============================================

        if (usuarioActual.rol === "administrador") {
          const [
            resultadoUsuarios,
            resultadoRoles,
          ] = await Promise.all([
            obtenerUsuariosLaboratorio(
              usuarioActual.laboratorioId
            ),

            obtenerRolesAsignables(),
          ]);

          setUsuarios(resultadoUsuarios);
          setRoles(resultadoRoles);
        }
      } catch (e: unknown) {
        setError(mensajeError(e));

        setUsuarios([]);
        setRoles([]);
      } finally {
        setCargando(false);
        setRefrescando(false);
      }
    },
    [usuarioActual, accesoPermitido]
  );

  // ===================================================
  // CARGAR AL ENTRAR
  // ===================================================

  useEffect(() => {
    if (
      !verificandoSesion &&
      accesoPermitido
    ) {
      void cargarDatos();
    }
  }, [
    verificandoSesion,
    accesoPermitido,
    cargarDatos,
  ]);

  // ===================================================
  // ACTUALIZAR
  // ===================================================

  const refrescar = async (): Promise<void> => {
    setRefrescando(true);

    await cargarDatos(false);
  };

  // ===================================================
  // FILTRAR USUARIOS
  // ===================================================

  const usuariosFiltrados = useMemo(() => {
    const termino = normalizarTexto(busqueda);

    return usuarios.filter((usuario) => {
      const contenido = normalizarTexto(
        [
          usuario.nombre,
          usuario.apellido,
          usuario.email,
          mostrarNombreRol(usuario.rol),
        ].join(" ")
      );

      const coincideBusqueda =
        !termino ||
        contenido.includes(termino);

      const coincideRol =
        filtroRol === "todos" ||
        usuario.rol === filtroRol;

      const coincideEstado =
        filtroEstado === "todos" ||
        (filtroEstado === "activo" &&
          usuario.activo === true) ||
        (filtroEstado === "inactivo" &&
          usuario.activo === false);

      return (
        coincideBusqueda &&
        coincideRol &&
        coincideEstado
      );
    });
  }, [
    usuarios,
    busqueda,
    filtroRol,
    filtroEstado,
  ]);

  // ===================================================
  // FILTRAR ROLES PARA SUPERADMINISTRADOR
  // ===================================================

  const rolesFiltrados = useMemo(() => {
    const termino = normalizarTexto(busqueda);

    return roles.filter((rol) => {
      const contenido = normalizarTexto(
        [
          rol.nombre,
          rol.descripcion,
          ...rol.permisos,
        ].join(" ")
      );

      return (
        !termino ||
        contenido.includes(termino)
      );
    });
  }, [roles, busqueda]);

  // ===================================================
  // ESTADÍSTICAS
  // ===================================================

  const cantidadActivos = usuarios.filter(
    (usuario) => usuario.activo
  ).length;

  const cantidadRecepcionistas = usuarios.filter(
    (usuario) =>
      usuario.rol === "recepcionista"
  ).length;

  const cantidadBioquimicos = usuarios.filter(
    (usuario) =>
      usuario.rol === "bioquimico"
  ).length;

  const rolesActivos = roles.filter(
    (rol) => rol.activo
  ).length;

  // ===================================================
  // LIMPIAR FILTROS
  // ===================================================

  const limpiarFiltros = (): void => {
    setBusqueda("");
    setFiltroRol("todos");
    setFiltroEstado("todos");
  };

  // ===================================================
  // ABRIR MODAL DE CAMBIO DE ROL
  // ===================================================

  const abrirCambioRol = (
    usuario: UsuarioRol
  ): void => {
    if (!esAdministrador) {
      return;
    }

    setUsuarioEditar(usuario);
    setRolSeleccionado(usuario.rol);
  };

  // ===================================================
  // CERRAR MODAL
  // ===================================================

  const cerrarCambioRol = (): void => {
    if (actualizando) {
      return;
    }

    setUsuarioEditar(null);
    setRolSeleccionado("");
  };

  // ===================================================
  // GUARDAR CAMBIO DE ROL
  // ===================================================

  const guardarRol = async (): Promise<void> => {
    if (
      !usuarioEditar ||
      !esAdministrador ||
      actualizando
    ) {
      return;
    }

    if (!rolSeleccionado) {
      mostrarMensaje(
        "Selecciona un rol",
        "Debes seleccionar un rol antes de guardar."
      );

      return;
    }

    if (
      rolSeleccionado === usuarioEditar.rol
    ) {
      mostrarMensaje(
        "Sin cambios",
        "El usuario ya tiene ese rol."
      );

      cerrarCambioRol();
      return;
    }

    const rolDisponible = roles.some(
      (rol) =>
        rol.id === rolSeleccionado &&
        rol.activo
    );

    if (!rolDisponible) {
      mostrarMensaje(
        "Rol no disponible",
        "Selecciona uno de los roles habilitados."
      );

      return;
    }

    try {
      setActualizando(true);

      await actualizarRolUsuario(
        usuarioEditar.id,
        rolSeleccionado
      );

      setUsuarioEditar(null);
      setRolSeleccionado("");

      await cargarDatos(false);

      mostrarMensaje(
        "Rol actualizado",
        "El rol del usuario fue actualizado correctamente."
      );
    } catch (e: unknown) {
      mostrarMensaje(
        "No se pudo actualizar",
        mensajeError(e)
      );
    } finally {
      setActualizando(false);
    }
  };

  // ===================================================
  // CONSULTAR ROL
  // ===================================================

  const obtenerRol = (
    rolId: string
  ): RolSistema | undefined => {
    return roles.find(
      (rol) => rol.id === rolId
    );
  };

  // ===================================================
  // CARGANDO SESIÓN
  // ===================================================

  if (verificandoSesion || (cargando && accesoPermitido)) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <StatusBar
          barStyle="dark-content"
          backgroundColor="#F8FAFC"
        />

        <View style={styles.loadingIcon}>
          <Text style={styles.loadingEmoji}>
            🛡️
          </Text>
        </View>

        <ActivityIndicator
          size="large"
          color={COLORES.azul}
        />

        <Text style={styles.loadingTitle}>
          Roles y permisos
        </Text>

        <Text style={styles.loadingText}>
          {verificandoSesion
            ? "Verificando sesión..."
            : "Cargando información..."}
        </Text>
      </SafeAreaView>
    );
  }

  // ===================================================
  // ACCESO NO DISPONIBLE
  // ===================================================

  if (!accesoPermitido) {
    return (
      <SafeAreaView style={styles.loadingPage}>
        <Text style={styles.loadingEmoji}>
          🔒
        </Text>

        <Text style={styles.loadingTitle}>
          Acceso restringido
        </Text>

        <Text style={styles.loadingText}>
          {error ||
            "Este módulo está disponible para Superadministrador y Administrador."}
        </Text>

        <Pressable
          style={[
            styles.primaryButton,
            { marginTop: 20 },
          ]}
          onPress={() =>
            router.replace("/")
          }
        >
          <Text style={styles.primaryButtonText}>
            Volver al Dashboard
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar
        barStyle="light-content"
        backgroundColor={COLORES.principal}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refrescando}
            onRefresh={() => {
              void refrescar();
            }}
            tintColor={COLORES.azul}
          />
        }
      >
        {/* ============================================
            ENCABEZADO
        ============================================ */}

        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              router.replace("/")
            }
          >
            <Text style={styles.backButtonText}>
              ‹
            </Text>
          </Pressable>

          <View style={styles.headerContent}>
            <Text style={styles.headerEyebrow}>
              {esSuperAdmin
                ? "SUPERADMINISTRACIÓN"
                : "ADMINISTRACIÓN"}
            </Text>

            <Text style={styles.headerTitle}>
              Roles y permisos
            </Text>

            <Text style={styles.headerDescription}>
              {esSuperAdmin
                ? "Consulta los roles y permisos registrados en el sistema."
                : "Gestiona los roles asignados al personal de tu laboratorio."}
            </Text>
          </View>

          <View style={styles.headerIcon}>
            <Text style={styles.headerEmoji}>
              🛡️
            </Text>
          </View>
        </View>

        {/* ============================================
            ESTADÍSTICAS
        ============================================ */}

        <View style={styles.statsGrid}>
          {esSuperAdmin ? (
            <>
              <Estadistica
                titulo="Roles"
                valor={roles.length}
                icono="🛡️"
                fondo="#DBEAFE"
              />

              <Estadistica
                titulo="Activos"
                valor={rolesActivos}
                icono="✓"
                fondo="#DCFCE7"
              />

              <Estadistica
                titulo="Inactivos"
                valor={
                  roles.length - rolesActivos
                }
                icono="○"
                fondo="#FEE2E2"
              />

              <Estadistica
                titulo="Permisos"
                valor={
                  new Set(
                    roles.flatMap(
                      (rol) => rol.permisos
                    )
                  ).size
                }
                icono="🔑"
                fondo="#EDE9FE"
              />
            </>
          ) : (
            <>
              <Estadistica
                titulo="Personal"
                valor={usuarios.length}
                icono="👥"
                fondo="#DBEAFE"
              />

              <Estadistica
                titulo="Activos"
                valor={cantidadActivos}
                icono="✓"
                fondo="#DCFCE7"
              />

              <Estadistica
                titulo="Recepción"
                valor={cantidadRecepcionistas}
                icono="💼"
                fondo="#CFFAFE"
              />

              <Estadistica
                titulo="Bioquímica"
                valor={cantidadBioquimicos}
                icono="🧪"
                fondo="#EDE9FE"
              />
            </>
          )}
        </View>

        {/* ============================================
            ERROR
        ============================================ */}

        {error !== "" && (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>
              {error}
            </Text>

            <Pressable
              style={styles.retryButton}
              onPress={() => {
                void cargarDatos();
              }}
            >
              <Text style={styles.retryText}>
                Reintentar
              </Text>
            </Pressable>
          </View>
        )}

        {/* ============================================
            BUSCADOR
        ============================================ */}

        <View style={styles.searchSection}>
          <View style={styles.searchContainer}>
            <Text style={styles.searchIcon}>
              🔎
            </Text>

            <TextInput
              style={styles.searchInput}
              value={busqueda}
              onChangeText={setBusqueda}
              placeholder={
                esSuperAdmin
                  ? "Buscar rol o permiso..."
                  : "Buscar nombre, apellido o correo..."
              }
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {esAdministrador && (
            <Pressable
              style={[
                styles.filterButton,
                mostrarFiltros &&
                  styles.filterButtonActive,
              ]}
              onPress={() =>
                setMostrarFiltros(
                  !mostrarFiltros
                )
              }
            >
              <Text
                style={[
                  styles.filterButtonText,
                  mostrarFiltros &&
                    styles.filterButtonTextActive,
                ]}
              >
                ⚙ Filtros
              </Text>
            </Pressable>
          )}
        </View>

        {/* ============================================
            FILTROS DEL ADMINISTRADOR
        ============================================ */}

        {esAdministrador && mostrarFiltros && (
          <View style={styles.filtersCard}>
            <View style={styles.filtersHeader}>
              <Text style={styles.filtersTitle}>
                Filtrar personal
              </Text>

              <Pressable onPress={limpiarFiltros}>
                <Text style={styles.clearText}>
                  Limpiar
                </Text>
              </Pressable>
            </View>

            <Text style={styles.filterLabel}>
              Rol
            </Text>

            <View style={styles.chips}>
              <FiltroChip
                texto="Todos"
                activo={filtroRol === "todos"}
                onPress={() =>
                  setFiltroRol("todos")
                }
              />

              <FiltroChip
                texto="Recepcionista"
                activo={
                  filtroRol === "recepcionista"
                }
                onPress={() =>
                  setFiltroRol("recepcionista")
                }
              />

              <FiltroChip
                texto="Bioquímico"
                activo={
                  filtroRol === "bioquimico"
                }
                onPress={() =>
                  setFiltroRol("bioquimico")
                }
              />
            </View>

            <Text
              style={[
                styles.filterLabel,
                styles.filterLabelSpacing,
              ]}
            >
              Estado
            </Text>

            <View style={styles.chips}>
              <FiltroChip
                texto="Todos"
                activo={
                  filtroEstado === "todos"
                }
                onPress={() =>
                  setFiltroEstado("todos")
                }
              />

              <FiltroChip
                texto="Activos"
                activo={
                  filtroEstado === "activo"
                }
                onPress={() =>
                  setFiltroEstado("activo")
                }
              />

              <FiltroChip
                texto="Inactivos"
                activo={
                  filtroEstado === "inactivo"
                }
                onPress={() =>
                  setFiltroEstado("inactivo")
                }
              />
            </View>
          </View>
        )}

        {/* ============================================
            SUPERADMINISTRADOR: ROLES DEL SISTEMA
        ============================================ */}

        {esSuperAdmin && (
          <>
            <View style={styles.listHeader}>
              <View>
                <Text style={styles.listTitle}>
                  Roles del sistema
                </Text>

                <Text style={styles.listSubtitle}>
                  Consulta de roles y permisos
                </Text>
              </View>

              <View style={styles.resultBadge}>
                <Text style={styles.resultBadgeText}>
                  {rolesFiltrados.length}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.roleGrid,
                {
                  justifyContent:
                    width >= 850
                      ? "space-between"
                      : "flex-start",
                },
              ]}
            >
              {rolesFiltrados.map((rol) => (
                <View
                  key={rol.id}
                  style={{
                    width:
                      width >= 850
                        ? "49%"
                        : "100%",
                  }}
                >
                  <TarjetaRol rol={rol} />
                </View>
              ))}
            </View>

            {rolesFiltrados.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>
                  🛡️
                </Text>

                <Text style={styles.emptyTitle}>
                  Sin resultados
                </Text>

                <Text style={styles.emptyText}>
                  No encontramos roles que coincidan
                  con la búsqueda.
                </Text>
              </View>
            )}
          </>
        )}

        {/* ============================================
            ADMINISTRADOR: PERSONAL
        ============================================ */}

        {esAdministrador && (
          <>
            <View style={styles.listHeader}>
              <View>
                <Text style={styles.listTitle}>
                  Personal
                </Text>

                <Text style={styles.listSubtitle}>
                  Usuarios del laboratorio
                </Text>
              </View>

              <View style={styles.resultBadge}>
                <Text style={styles.resultBadgeText}>
                  {usuariosFiltrados.length}
                </Text>
              </View>
            </View>

            {usuariosFiltrados.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>
                  🔎
                </Text>

                <Text style={styles.emptyTitle}>
                  Sin resultados
                </Text>

                <Text style={styles.emptyText}>
                  No encontramos personal que
                  coincida con la búsqueda.
                </Text>

                <Pressable onPress={limpiarFiltros}>
                  <Text style={styles.emptyAction}>
                    Limpiar búsqueda
                  </Text>
                </Pressable>
              </View>
            ) : (
              usuariosFiltrados.map((usuario) => (
                <View
                  key={usuario.id}
                  style={styles.userCard}
                >
                  <View style={styles.userTop}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {(usuario.nombre || "U")
                          .charAt(0)
                          .toUpperCase()}
                      </Text>
                    </View>

                    <View style={styles.userData}>
                      <Text style={styles.userName}>
                        {nombreCompleto(usuario)}
                      </Text>

                      <Text style={styles.userEmail}>
                        {usuario.email}
                      </Text>

                      <View style={styles.badges}>
                        <View
                          style={[
                            styles.roleBadge,
                            usuario.rol === "bioquimico"
                              ? styles.roleBioquimico
                              : styles.roleRecepcionista,
                          ]}
                        >
                          <Text
                            style={[
                              styles.roleText,
                              usuario.rol === "bioquimico"
                                ? styles.roleBioquimicoText
                                : styles.roleRecepcionistaText,
                            ]}
                          >
                            {mostrarNombreRol(
                              usuario.rol
                            )}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            usuario.activo
                              ? styles.statusActive
                              : styles.statusInactive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              usuario.activo
                                ? styles.statusActiveText
                                : styles.statusInactiveText,
                            ]}
                          >
                            ●{" "}
                            {usuario.activo
                              ? "Activo"
                              : "Inactivo"}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  <View style={styles.actions}>
                    <Pressable
                      style={[
                        styles.actionButton,
                        styles.detailButton,
                      ]}
                      onPress={() =>
                        setUsuarioDetalle(usuario)
                      }
                    >
                      <Text style={styles.detailButtonText}>
                        Ver detalle
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.actionButton,
                        styles.editButton,
                      ]}
                      onPress={() =>
                        abrirCambioRol(usuario)
                      }
                    >
                      <Text style={styles.editButtonText}>
                        Cambiar rol
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>

      {/* ==============================================
          MODAL: DETALLE DEL USUARIO
      ============================================== */}

      <Modal
        visible={usuarioDetalle !== null}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setUsuarioDetalle(null)
        }
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>
                    Detalle del usuario
                  </Text>

                  <Text style={styles.modalSubtitle}>
                    Información de la cuenta
                  </Text>
                </View>

                <Pressable
                  style={styles.modalClose}
                  onPress={() =>
                    setUsuarioDetalle(null)
                  }
                >
                  <Text style={styles.modalCloseText}>
                    ×
                  </Text>
                </Pressable>
              </View>

              {usuarioDetalle && (
                <>
                  <Detalle
                    titulo="Nombre"
                    valor={usuarioDetalle.nombre}
                  />

                  <Detalle
                    titulo="Apellido"
                    valor={usuarioDetalle.apellido}
                  />

                  <Detalle
                    titulo="Correo"
                    valor={usuarioDetalle.email}
                  />

                  <Detalle
                    titulo="Rol"
                    valor={mostrarNombreRol(
                      usuarioDetalle.rol
                    )}
                  />

                  <Detalle
                    titulo="Estado"
                    valor={
                      usuarioDetalle.activo
                        ? "Activo"
                        : "Inactivo"
                    }
                  />

                  <Text style={styles.permissionsTitle}>
                    Permisos del rol
                  </Text>

                  <View style={styles.permissionsContainer}>
                    {obtenerRol(
                      usuarioDetalle.rol
                    )?.permisos.length ? (
                      obtenerRol(
                        usuarioDetalle.rol
                      )?.permisos.map((permiso) => (
                        <View
                          key={permiso}
                          style={styles.permissionItem}
                        >
                          <Text style={styles.permissionIcon}>
                            ✓
                          </Text>

                          <Text style={styles.permissionText}>
                            {permiso}
                          </Text>
                        </View>
                      ))
                    ) : (
                      <Text style={styles.noPermissions}>
                        No hay permisos registrados
                        para este rol.
                      </Text>
                    )}
                  </View>
                </>
              )}

              <Pressable
                style={styles.primaryButton}
                onPress={() =>
                  setUsuarioDetalle(null)
                }
              >
                <Text style={styles.primaryButtonText}>
                  Cerrar
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==============================================
          MODAL: CAMBIAR ROL
      ============================================== */}

      <Modal
        visible={usuarioEditar !== null}
        transparent
        animationType="slide"
        onRequestClose={cerrarCambioRol}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>
                    Cambiar rol
                  </Text>

                  <Text style={styles.modalSubtitle}>
                    Selecciona el rol del usuario
                  </Text>
                </View>

                <Pressable
                  style={styles.modalClose}
                  onPress={cerrarCambioRol}
                  disabled={actualizando}
                >
                  <Text style={styles.modalCloseText}>
                    ×
                  </Text>
                </Pressable>
              </View>

              {usuarioEditar && (
                <View style={styles.editUser}>
                  <View style={styles.avatarLarge}>
                    <Text style={styles.avatarLargeText}>
                      {(usuarioEditar.nombre || "U")
                        .charAt(0)
                        .toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.editUserData}>
                    <Text style={styles.editUserName}>
                      {nombreCompleto(usuarioEditar)}
                    </Text>

                    <Text style={styles.editUserEmail}>
                      {usuarioEditar.email}
                    </Text>
                  </View>
                </View>
              )}

              <Text style={styles.roleSelectTitle}>
                Rol
              </Text>

              {roles.map((rol) => {
                const seleccionado =
                  rolSeleccionado === rol.id;

                return (
                  <Pressable
                    key={rol.id}
                    style={[
                      styles.roleOption,
                      seleccionado &&
                        styles.roleOptionSelected,
                    ]}
                    onPress={() =>
                      setRolSeleccionado(rol.id)
                    }
                    disabled={actualizando}
                  >
                    <View
                      style={[
                        styles.radio,
                        seleccionado &&
                          styles.radioSelected,
                      ]}
                    >
                      {seleccionado && (
                        <View style={styles.radioInner} />
                      )}
                    </View>

                    <View style={styles.roleOptionContent}>
                      <Text style={styles.roleOptionTitle}>
                        {rol.nombre}
                      </Text>

                      <Text
                        style={
                          styles.roleOptionDescription
                        }
                      >
                        {rol.descripcion ||
                          `${rol.permisos.length} permisos asignados`}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={cerrarCambioRol}
                  disabled={actualizando}
                >
                  <Text style={styles.secondaryButtonText}>
                    Cancelar
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.primaryButton,
                    styles.flexButton,
                    actualizando &&
                      styles.buttonDisabled,
                  ]}
                  onPress={() => {
                    void guardarRol();
                  }}
                  disabled={actualizando}
                >
                  {actualizando ? (
                    <ActivityIndicator
                      size="small"
                      color="#FFFFFF"
                    />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      Guardar cambios
                    </Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// =====================================================
// ESTILOS
// =====================================================

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: COLORES.fondo,
  },

  scroll: {
    paddingBottom: 40,
  },

  header: {
    minHeight: 190,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 25,
    paddingBottom: 25,
    backgroundColor: COLORES.principal,
  },

  backButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.2)",
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,.1)",
  },

  backButtonText: {
    marginTop: -4,
    color: COLORES.blanco,
    fontSize: 33,
    fontWeight: "300",
  },

  headerContent: {
    flex: 1,
  },

  headerEyebrow: {
    color: "#C7D2FE",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1,
  },

  headerTitle: {
    marginTop: 5,
    color: COLORES.blanco,
    fontSize: 25,
    fontWeight: "800",
  },

  headerDescription: {
    marginTop: 5,
    maxWidth: 270,
    color: "#E0E7FF",
    fontSize: 10,
    lineHeight: 15,
  },

  headerIcon: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,.12)",
  },

  headerEmoji: {
    fontSize: 26,
  },

  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    paddingHorizontal: 14,
    marginTop: -16,
  },

  statCard: {
    width: "48.5%",
    minHeight: 107,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 16,
    backgroundColor: COLORES.blanco,
  },

  statIcon: {
    width: 35,
    height: 35,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },

  statEmoji: {
    fontSize: 16,
  },

  statValue: {
    marginTop: 8,
    color: COLORES.texto,
    fontSize: 21,
    fontWeight: "900",
  },

  statTitle: {
    marginTop: 1,
    color: COLORES.gris,
    fontSize: 9,
    fontWeight: "700",
  },

  searchSection: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    marginTop: 20,
  },

  searchContainer: {
    minHeight: 49,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 13,
    backgroundColor: COLORES.blanco,
  },

  searchIcon: {
    marginRight: 8,
    fontSize: 14,
  },

  searchInput: {
    flex: 1,
    color: COLORES.texto,
    fontSize: 11,
  },

  filterButton: {
    minWidth: 86,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 13,
    backgroundColor: COLORES.blanco,
  },

  filterButtonActive: {
    borderColor: "#6366F1",
    backgroundColor: "#EEF2FF",
  },

  filterButtonText: {
    color: "#475569",
    fontSize: 9,
    fontWeight: "800",
  },

  filterButtonTextActive: {
    color: "#4338CA",
  },

  filtersCard: {
    marginHorizontal: 14,
    marginTop: 10,
    padding: 15,
    borderWidth: 1,
    borderColor: "#E0E7FF",
    borderRadius: 15,
    backgroundColor: COLORES.blanco,
  },

  filtersHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  filtersTitle: {
    color: COLORES.texto,
    fontSize: 13,
    fontWeight: "800",
  },

  clearText: {
    color: COLORES.azul,
    fontSize: 9,
    fontWeight: "800",
  },

  filterLabel: {
    marginBottom: 7,
    color: "#475569",
    fontSize: 9,
    fontWeight: "800",
  },

  filterLabelSpacing: {
    marginTop: 14,
  },

  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },

  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 20,
    backgroundColor: COLORES.blanco,
  },

  chipActive: {
    borderColor: "#6366F1",
    backgroundColor: "#EEF2FF",
  },

  chipText: {
    color: COLORES.gris,
    fontSize: 9,
    fontWeight: "700",
  },

  chipTextActive: {
    color: "#4338CA",
  },

  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginTop: 25,
    marginBottom: 11,
  },

  listTitle: {
    color: COLORES.texto,
    fontSize: 18,
    fontWeight: "800",
  },

  listSubtitle: {
    marginTop: 2,
    color: COLORES.gris,
    fontSize: 9,
  },

  resultBadge: {
    minWidth: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: "#E0E7FF",
  },

  resultBadgeText: {
    color: "#4338CA",
    fontSize: 10,
    fontWeight: "900",
  },

  roleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 14,
  },

  userCard: {
    marginHorizontal: 14,
    marginBottom: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 16,
    backgroundColor: COLORES.blanco,
  },

  userTop: {
    flexDirection: "row",
  },

  avatar: {
    width: 49,
    height: 49,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
    borderRadius: 14,
    backgroundColor: "#E0E7FF",
  },

  avatarText: {
    color: "#4338CA",
    fontSize: 19,
    fontWeight: "900",
  },

  userData: {
    flex: 1,
  },

  userName: {
    color: COLORES.texto,
    fontSize: 13,
    fontWeight: "800",
  },

  userEmail: {
    marginTop: 3,
    color: COLORES.gris,
    fontSize: 9,
  },

  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 7,
  },

  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 15,
    backgroundColor: "#E0F2FE",
  },

  roleRecepcionista: {
    backgroundColor: "#E0F2FE",
  },

  roleBioquimico: {
    backgroundColor: "#EDE9FE",
  },

  roleText: {
    fontSize: 8,
    fontWeight: "800",
  },

  roleRecepcionistaText: {
    color: "#0369A1",
    fontSize: 8,
    fontWeight: "800",
  },

  roleBioquimicoText: {
    color: "#6D28D9",
  },

  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 15,
  },

  statusActive: {
    backgroundColor: COLORES.verdeClaro,
  },

  statusInactive: {
    backgroundColor: COLORES.rojoClaro,
  },

  statusText: {
    fontSize: 8,
    fontWeight: "800",
  },

  statusActiveText: {
    color: COLORES.verde,
  },

  statusInactiveText: {
    color: COLORES.rojo,
  },

  actions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 13,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },

  actionButton: {
    minHeight: 39,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },

  detailButton: {
    backgroundColor: "#EDE9FE",
  },

  detailButtonText: {
    color: "#6D28D9",
    fontSize: 9,
    fontWeight: "800",
  },

  editButton: {
    backgroundColor: "#FEF3C7",
  },

  editButtonText: {
    color: "#A16207",
    fontSize: 9,
    fontWeight: "800",
  },

  emptyCard: {
    alignItems: "center",
    marginHorizontal: 14,
    padding: 35,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 16,
    backgroundColor: COLORES.blanco,
  },

  emptyIcon: {
    fontSize: 34,
  },

  emptyTitle: {
    marginTop: 10,
    color: "#334155",
    fontSize: 14,
    fontWeight: "800",
  },

  emptyText: {
    marginTop: 5,
    color: COLORES.gris,
    fontSize: 9,
    textAlign: "center",
  },

  emptyAction: {
    marginTop: 12,
    color: COLORES.azul,
    fontSize: 9,
    fontWeight: "800",
  },

  loadingPage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
    padding: 25,
  },

  loadingIcon: {
    width: 67,
    height: 67,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
    borderRadius: 20,
    backgroundColor: "#E0E7FF",
  },

  loadingEmoji: {
    fontSize: 30,
  },

  loadingTitle: {
    marginTop: 15,
    color: COLORES.texto,
    fontSize: 18,
    fontWeight: "800",
  },

  loadingText: {
    marginTop: 4,
    color: COLORES.gris,
    fontSize: 10,
    textAlign: "center",
  },

  errorCard: {
    marginHorizontal: 14,
    marginTop: 15,
    padding: 15,
    backgroundColor: COLORES.rojoClaro,
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
  },

  errorText: {
    color: COLORES.rojo,
    fontSize: 11,
    lineHeight: 18,
  },

  retryButton: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORES.blanco,
    borderRadius: 8,
  },

  retryText: {
    color: COLORES.rojo,
    fontWeight: "800",
    fontSize: 11,
  },

  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
    backgroundColor: "rgba(15,23,42,.65)",
  },

  modalCard: {
    maxHeight: "90%",
    padding: 19,
    borderRadius: 20,
    backgroundColor: COLORES.blanco,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 17,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORES.borde,
  },

  modalTitle: {
    color: COLORES.texto,
    fontSize: 18,
    fontWeight: "800",
  },

  modalSubtitle: {
    marginTop: 3,
    color: COLORES.gris,
    fontSize: 9,
  },

  modalClose: {
    width: 35,
    height: 35,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
  },

  modalCloseText: {
    marginTop: -2,
    color: "#475569",
    fontSize: 22,
  },

  detailItem: {
    marginBottom: 8,
    padding: 11,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
  },

  detailLabel: {
    color: COLORES.gris,
    fontSize: 8,
    fontWeight: "700",
  },

  detailValue: {
    marginTop: 3,
    color: COLORES.texto,
    fontSize: 10,
    fontWeight: "700",
  },

  permissionsTitle: {
    marginTop: 10,
    marginBottom: 8,
    color: COLORES.texto,
    fontSize: 11,
    fontWeight: "800",
  },

  permissionsContainer: {
    marginBottom: 15,
    padding: 12,
    borderRadius: 11,
    backgroundColor: "#F8FAFC",
  },

  permissionItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 7,
  },

  permissionIcon: {
    marginRight: 7,
    color: "#10B981",
    fontSize: 9,
    fontWeight: "900",
  },

  permissionText: {
    flex: 1,
    color: "#475569",
    fontSize: 8,
    lineHeight: 12,
  },

  noPermissions: {
    color: "#94A3B8",
    fontSize: 9,
  },

  editUser: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 19,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
  },

  avatarLarge: {
    width: 49,
    height: 49,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 11,
    borderRadius: 14,
    backgroundColor: "#E0E7FF",
  },

  avatarLargeText: {
    color: "#4338CA",
    fontSize: 19,
    fontWeight: "900",
  },

  editUserData: {
    flex: 1,
  },

  editUserName: {
    color: COLORES.texto,
    fontSize: 12,
    fontWeight: "800",
  },

  editUserEmail: {
    marginTop: 3,
    color: COLORES.gris,
    fontSize: 9,
  },

  roleSelectTitle: {
    marginBottom: 9,
    color: "#334155",
    fontSize: 10,
    fontWeight: "800",
  },

  roleOption: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORES.borde,
    borderRadius: 12,
    backgroundColor: COLORES.blanco,
  },

  roleOptionSelected: {
    borderColor: "#6366F1",
    backgroundColor: "#EEF2FF",
  },

  radio: {
    width: 19,
    height: 19,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    borderWidth: 2,
    borderColor: "#CBD5E1",
    borderRadius: 10,
  },

  radioSelected: {
    borderColor: COLORES.azul,
  },

  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORES.azul,
  },

  roleOptionContent: {
    flex: 1,
  },

  roleOptionTitle: {
    color: COLORES.texto,
    fontSize: 11,
    fontWeight: "800",
  },

  roleOptionDescription: {
    marginTop: 2,
    color: COLORES.gris,
    fontSize: 8,
    lineHeight: 12,
  },

  modalActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },

  primaryButton: {
    minHeight: 45,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 17,
    borderRadius: 11,
    backgroundColor: COLORES.azul,
  },

  primaryButtonText: {
    color: COLORES.blanco,
    fontSize: 10,
    fontWeight: "800",
  },

  secondaryButton: {
    minHeight: 45,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 17,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 11,
    backgroundColor: COLORES.blanco,
  },

  secondaryButtonText: {
    color: "#475569",
    fontSize: 10,
    fontWeight: "800",
  },

  flexButton: {
    flex: 1,
  },

  buttonDisabled: {
    opacity: 0.55,
  },
});