<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#1e1b4b">
  <title>Registro Pedagógico Personal</title>
  <link rel="manifest" href="./manifest.json">
  <script src="https://cdn.tailwindcss.com"></script>
  <!-- PDF.js (Importador SIE) -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  <script>
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  </script>
  <!-- SheetJS con soporte de estilos (.xlsx) y jsPDF + AutoTable -->
  <script src="https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"></script>
</head>
<body class="bg-slate-100 text-slate-800 min-h-screen antialiased">

  <!-- ===================================================================== -->
  <!-- PANTALLA 1: LOGIN DUAL (DOCENTE / CONSULTA FAMILIAS)                  -->
  <!-- ===================================================================== -->
  <div id="pantallaLogin" class="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900">
    <div id="cardContenedorLogin" class="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 transition-all">
      <div class="bg-indigo-950 text-white p-6 text-center">
        <div class="w-12 h-12 mx-auto mb-2 rounded-2xl bg-indigo-600/40 border border-indigo-400/30 flex items-center justify-center text-2xl">
          📘
        </div>
        <h1 class="text-lg font-extrabold tracking-tight">Cuaderno Pedagógico Digital</h1>
        <p class="text-xs text-indigo-200 mt-0.5">Gestión de Calificaciones, Asistencia y Seguimiento</p>
      </div>

      <div class="p-6 space-y-5">
        <div class="flex gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200">
          <button type="button" id="tabLoginDocente" class="flex-1 py-2 text-xs font-extrabold rounded-xl bg-indigo-600 text-white">
            👨‍🏫 Acceso Docente
          </button>
          <button type="button" id="tabLoginFamilias" class="flex-1 py-2 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-100">
            👨‍👩‍👧 Consulta Familias
          </button>
        </div>

        <!-- Panel Docente -->
        <div id="panelLoginDocente">
          <form id="formLoginDocente" class="space-y-4">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">PIN de Acceso Docente</label>
              <div class="relative">
                <input type="password" id="loginPinDocente" required placeholder="Ingrese su PIN maestro"
                  class="w-full border-2 border-slate-200 focus:border-indigo-600 rounded-xl px-3.5 py-2.5 text-sm font-bold outline-none pr-10">
                <button type="button" id="btnTogglePin" title="Mostrar/Ocultar PIN"
                  class="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 text-sm">
                  👁️
                </button>
              </div>
            </div>
            <p id="msgLoginDocente" class="hidden text-xs text-rose-600 font-bold text-center bg-rose-50 p-2 rounded-xl border border-rose-200"></p>
            <button type="submit" id="btnEntrarDocente"
              class="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs py-3 rounded-xl shadow-md transition">
              Ingresar al Sistema
            </button>
          </form>
        </div>

        <!-- Panel Consulta Familias -->
        <div id="panelLoginFamilias" class="hidden space-y-4">
          <form id="formLoginFamilias" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Cédula de Identidad (CI)</label>
              <input type="text" id="famCi" required placeholder="Ej. 12345678"
                class="w-full border-2 border-slate-200 focus:border-emerald-600 rounded-xl px-3 py-2 text-xs font-bold outline-none">
            </div>
            <div>
              <label class="block text-xs font-bold text-slate-700 mb-1">Fecha de Nacimiento</label>
              <input type="date" id="famFechaNac" required
                class="w-full border-2 border-slate-200 focus:border-emerald-600 rounded-xl px-3 py-2 text-xs font-bold outline-none">
            </div>
            <button type="submit" id="btnConsultarFamilia"
              class="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-md transition">
              Consultar Boletín
            </button>
          </form>
          <div id="resultadoConsultaFamilia" class="hidden pt-2 border-t border-slate-200"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- ===================================================================== -->
  <!-- PANTALLA 2: SISTEMA DOCENTE                                           -->
  <!-- ===================================================================== -->
  <div id="appDocente" class="hidden min-h-screen flex flex-col">
    <div id="sidebarBackdrop" class="hidden fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40"></div>

    <aside id="sidebarMenu"
      class="fixed top-0 left-0 h-full w-72 bg-white shadow-2xl z-50 transform -translate-x-full transition-transform duration-200 ease-out flex flex-col justify-between border-r border-slate-200">
      <div>
        <div class="bg-indigo-950 text-white p-4 flex items-center justify-between">
          <div>
            <h2 class="text-sm font-extrabold">Cuaderno Pedagógico</h2>
            <p class="text-[11px] text-indigo-300">Menú de Módulos</p>
          </div>
          <button id="btnCerrarSidebar" class="text-indigo-200 hover:text-white text-lg font-bold px-2 py-1 rounded-lg">✕</button>
        </div>

        <nav class="p-3 space-y-1.5">
          <button data-tab="vistaNotas" data-titulo="1. Sábana de Calificaciones"
            class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-sm flex items-center gap-2.5 transition">
            <span>📊</span> <span>1. Calificaciones</span>
          </button>
          <button data-tab="vistaAsistencia" data-titulo="2. Control de Asistencia"
            class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition">
            <span>🗓️</span> <span>2. Asistencia</span>
          </button>
          <button data-tab="vistaComportamiento" data-titulo="3. Registro de Comportamiento"
            class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition">
            <span>📝</span> <span>3. Comportamiento</span>
          </button>
          <button data-tab="vistaRendimiento" data-titulo="4. Rendimiento y Ficha Individual"
            class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition">
            <span>🎓</span> <span>4. Rendimiento</span>
          </button>
          <button data-tab="vistaAdmin" data-titulo="5. Administración y Configuración"
            class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition">
            <span>⚙️</span> <span>5. Administración</span>
          </button>
        </nav>
      </div>

      <div class="p-3 border-t border-slate-200">
        <button id="btnCerrarSesion"
          class="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition">
          <span>🚪</span> <span>Cerrar Sesión</span>
        </button>
      </div>
    </aside>

    <header id="headerPrincipalDocente" class="bg-indigo-950 text-white sticky top-0 z-30 shadow-md">
      <div class="max-w-full mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
        <div class="flex items-center gap-3">
          <button id="btnMenuHamburguesa" aria-label="Abrir menú"
            class="p-1.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 border border-indigo-700/70 text-white active:scale-95 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/>
            </svg>
          </button>
          <div>
            <h1 id="tituloModuloActivo" class="text-sm sm:text-base font-extrabold tracking-tight">1. Sábana de Calificaciones</h1>
            <p class="text-[10px] text-indigo-300 hidden sm:block">Cuaderno Pedagógico Personal • Offline-First</p>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button id="btnSincronizarManual" class="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition">
            🔄 Sincronizar
          </button>
          <span id="badgeConexion" class="bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[11px] font-bold px-2.5 py-1 rounded-full">
            🟢 Sincronizado
          </span>
        </div>
      </div>
    </header>

    <main id="mainContenedorDocente" class="max-w-full w-full mx-auto px-2 sm:px-4 pt-2 pb-2 space-y-2 flex-1">
      <div id="bannerAlertaPeriodo" class="hidden"></div>

      <!-- MÓDULO 1: SÁBANA DE CALIFICACIONES -->
      <section id="vistaNotas" class="vista-modulo space-y-1.5">
        <div id="barraFiltrosSabana" class="bg-white p-2 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-4 gap-1.5">
          <select id="sabanaSelectColegio" class="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"></select>
          <select id="sabanaSelectCurso" class="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"></select>
          <select id="sabanaSelectPeriodo" class="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold"></select>
          <input type="text" id="txtBuscarEstSabana" placeholder="🔍 Filtrar estudiante..."
            class="border border-slate-300 rounded-lg px-3 py-1.5 text-xs">
        </div>

        <div class="bg-white p-1.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-1.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <button id="btnToggleAsistenciaSabana" class="bg-sky-100 hover:bg-sky-200 text-sky-900 border border-sky-300 text-xs font-bold px-2.5 py-1 rounded-lg">
              👁️ Asistencia Semanal
            </button>
            <div class="inline-flex items-center bg-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              <button id="btnSemanaAnterior" title="Semana anterior" class="px-2 py-1 hover:bg-slate-200 text-xs font-black">◀</button>
              <span id="lblSemanaSabana" class="px-2 py-1 text-[11px] font-bold text-slate-700">Semana actual</span>
              <button id="btnSemanaSiguiente" title="Semana siguiente" class="px-2 py-1 hover:bg-slate-200 text-xs font-black">▶</button>
            </div>
            <button id="btnSemanaHoy" class="text-[11px] font-bold text-indigo-600 hover:underline px-1">Hoy</button>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button id="btnToggleExpandirSabana" title="Expandir sábana para ver más filas"
              class="bg-indigo-100 hover:bg-indigo-200 text-indigo-900 border border-indigo-300 text-xs font-bold px-2.5 py-1 rounded-lg">
              ⛶ Expandir
            </button>
            <button id="btnToggleExtraSabana" title="Mostrar u ocultar columna Extra"
              class="bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-bold px-2.5 py-1 rounded-lg">
              🏅 Extra
            </button>
            <button id="btnToggleResumenSabana" class="bg-slate-800 hover:bg-slate-900 text-amber-300 text-xs font-bold px-2.5 py-1 rounded-lg">
              📊 Resumen Anual
            </button>
            <button id="btnToggleAuxiliarSabana" class="bg-purple-800 hover:bg-purple-900 text-purple-100 text-xs font-bold px-2.5 py-1 rounded-lg">
              🧮 Auxiliar / Rúbricas
            </button>
            <button id="btnExportSabanaExcel" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-2.5 py-1 rounded-lg">
              📗 Excel Notas
            </button>
            <button id="btnExportSabanaPdf" class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-2.5 py-1 rounded-lg">
              📕 PDF Notas
            </button>
          </div>
        </div>

        <div id="contenedorTablaSabana" class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto max-h-[calc(100vh-148px)]"></div>
      </section>

      <!-- MÓDULO 2: CONTROL DE ASISTENCIA -->
      <section id="vistaAsistencia" class="vista-modulo hidden space-y-3">
        <div class="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
          <div>
            <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Unidad Educativa:</label>
            <select id="asisSelectColegio" class="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          </div>
          <div>
            <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Curso / Área:</label>
            <select id="asisSelectCurso" class="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          </div>
          <div>
            <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Trimestre / Periodo:</label>
            <select id="asisSelectPeriodo" class="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          </div>
          <div>
            <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Fecha pase de lista:</label>
            <input type="date" id="asisFechaPase" class="w-full border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold">
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div class="p-3 bg-slate-50 border-b flex items-center justify-between">
              <h2 class="text-xs font-extrabold uppercase text-slate-700">Pase de Lista Diario</h2>
              <button id="btnTodosPresentes" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-1.5 rounded-xl">
                ✅ Todos Presentes
              </button>
            </div>
            <div class="overflow-y-auto max-h-[65vh]">
              <table class="w-full text-xs text-left">
                <thead class="bg-slate-100 text-slate-600 sticky top-0">
                  <tr>
                    <th class="py-2 px-3">#</th>
                    <th class="py-2 px-3">Estudiante</th>
                    <th class="py-2 px-3 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody id="tbodyPaseAsistencia"></tbody>
              </table>
            </div>
          </div>

          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div class="p-3 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-xs font-extrabold uppercase text-slate-700">Consolidado del Periodo</h2>
                <p id="lblDiasRegistradosRango" class="text-[11px] text-slate-500">0 llamadas registradas</p>
              </div>
              <div class="flex gap-1.5">
                <button id="btnExportAsisExcel" class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-2.5 py-1.5 rounded-xl">
                  📗 Excel Asistencia
                </button>
                <button id="btnExportAsisPdf" class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-2.5 py-1.5 rounded-xl">
                  📕 PDF Asistencia
                </button>
              </div>
            </div>
            <div class="overflow-x-auto overflow-y-auto max-h-[65vh]">
              <table class="w-full text-xs text-left">
                <thead id="theadHistorialAsistencia" class="bg-slate-100 text-slate-600 sticky top-0">
                  <tr>
                    <th class="py-2 px-2">#</th>
                    <th class="py-2 px-2">Estudiante</th>
                    <th class="py-2 px-2 text-center text-emerald-700">P</th>
                    <th class="py-2 px-2 text-center text-rose-600">F</th>
                    <th class="py-2 px-2 text-center text-amber-600">R</th>
                    <th class="py-2 px-2 text-center text-sky-700">L</th>
                    <th class="py-2 px-2 text-right">%</th>
                  </tr>
                </thead>
                <tbody id="tbodyHistorialAsistencia"></tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <!-- MÓDULO 3: REGISTRO DE COMPORTAMIENTO -->
      <section id="vistaComportamiento" class="vista-modulo hidden space-y-4">
        <div class="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select id="compSelectColegio" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          <select id="compSelectCurso" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          <select id="compFiltroTipo" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold">
            <option value="TODOS">Todos los reportes</option>
            <option value="Mérito / Positivo">Mérito / Positivo</option>
            <option value="Llamada de atención">Llamada de atención</option>
            <option value="Incumplimiento">Incumplimiento</option>
            <option value="Citación a padres">Citación a padres</option>
          </select>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3 h-fit">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">Nuevo Reporte / Observación</h2>
            <form id="formComportamiento" class="space-y-2.5">
              <input type="hidden" id="hdnIdComp">
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Estudiante:</label>
                <select id="compSelectEstudiante" required class="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label class="block text-[11px] font-bold text-slate-600 mb-1">Fecha:</label>
                  <input type="date" id="compFecha" required class="w-full border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
                </div>
                <div>
                  <label class="block text-[11px] font-bold text-slate-600 mb-1">Tipo:</label>
                  <select id="compTipo" class="w-full border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold">
                    <option value="Llamada de atención">Llamada de atención</option>
                    <option value="Incumplimiento">Incumplimiento</option>
                    <option value="Citación a padres">Citación a padres</option>
                    <option value="Mérito / Positivo">Mérito / Positivo</option>
                  </select>
                </div>
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-600 mb-1">Detalle / Descripción:</label>
                <textarea id="compDetalle" rows="3" required placeholder="Describa la situación ocurrida en aula..."
                  class="w-full border border-slate-300 rounded-xl p-2.5 text-xs outline-none focus:border-indigo-600"></textarea>
              </div>
              <button type="submit" class="w-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2.5 rounded-xl">
                Guardar Reporte
              </button>
            </form>
          </div>

          <div class="lg:col-span-2 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">Historial del Curso</h2>
            <div id="listaHistorialComportamiento" class="space-y-2 max-h-[65vh] overflow-y-auto"></div>
          </div>
        </div>
      </section>

      <!-- MÓDULO 4: RENDIMIENTO Y FICHA INDIVIDUAL -->
      <section id="vistaRendimiento" class="vista-modulo hidden space-y-4">
        <div class="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
          <select id="rendSelectColegio" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          <select id="rendSelectCurso" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          <select id="rendSelectEstudiante" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold"></select>
          <button id="btnExportFichaPdf" class="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold py-2 px-3 rounded-xl">
            📕 Imprimir Ficha PDF
          </button>
        </div>

        <div id="contenedorFichaRendimiento" class="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm"></div>
      </section>

      <!-- MÓDULO 5: ADMINISTRACIÓN -->
      <section id="vistaAdmin" class="vista-modulo hidden space-y-4">
        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.0 Datos del Docente (Encabezados de Reporte)</h2>
            <span id="lblDocenteGuardado" class="hidden text-[11px] font-bold text-emerald-700">✅ Guardado</span>
          </div>
          <form id="formNombreDocente" class="flex flex-col sm:flex-row gap-2">
            <input type="text" id="txtNombreDocenteAdmin" required placeholder="Apellidos y Nombres del Docente"
              class="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold uppercase">
            <button type="submit" class="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold px-4 py-2 rounded-xl">
              Guardar Nombre
            </button>
          </form>
        </div>

        <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.1 Unidades Educativas y Régimen</h2>
          <form id="formColegio" class="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input type="hidden" id="hdnIdColegio">
            <input type="text" id="txtNombreColegio" required placeholder="Nombre Unidad Educativa"
              class="sm:col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold">
            <input type="number" id="txtGestionColegio" required value="2026"
              class="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-center">
            <select id="selTipoPeriodo" class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-semibold">
              <option value="Trimestral">Trimestral</option>
              <option value="Bimestral">Bimestral</option>
              <option value="Semestral">Semestral</option>
              <option value="Anual">Anual</option>
            </select>
            <button type="submit" class="sm:col-span-4 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 rounded-xl">
              Guardar Unidad Educativa
            </button>
          </form>
          <div id="listaColegiosAdmin" class="space-y-1.5"></div>
        </div>

        <div class="bg-indigo-50 border border-indigo-200 p-3 rounded-2xl flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-extrabold text-indigo-950">Configurando actualmente:</span>
          <select id="adminSelectColegio" class="border border-indigo-300 bg-white rounded-xl px-3 py-1.5 text-xs font-bold text-indigo-950 min-w-[260px]"></select>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.2 Periodos y Fechas de Cierre</h2>
            <form id="formPeriodo" class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="hidden" id="hdnIdPeriodo">
              <input type="text" id="txtNombrePeriodo" required placeholder="Ej. 1er Trimestre"
                class="border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold">
              <input type="date" id="txtInicioPeriodo" required class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
              <input type="date" id="txtFinPeriodo" required class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs">
              <button type="submit" class="sm:col-span-3 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold py-2 rounded-xl">
                Guardar Periodo
              </button>
            </form>
            <div id="listaPeriodosAdmin" class="space-y-1.5"></div>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.3 Dimensiones y Modo Individual</h2>
              <span id="lblSumaDimensiones" class="text-[11px] font-bold text-indigo-700">Total: 0 pts</span>
            </div>
            <form id="formDimension" class="grid grid-cols-2 sm:grid-cols-6 gap-2">
              <input type="hidden" id="hdnIdDim">
              <input type="text" id="txtNombreDim" required placeholder="Ej. Saber / Auto"
                class="col-span-2 sm:col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold">
              <input type="number" id="txtPuntajeDim" required min="1" max="100" placeholder="Pts"
                class="border border-slate-300 rounded-xl px-2.5 py-2 text-xs font-bold text-center">
              <select id="selModoDim" class="col-span-1 sm:col-span-2 border border-slate-300 rounded-xl px-2 py-2 text-xs font-semibold">
                <option value="DIRECTO_PESO">Directo sobre peso</option>
                <option value="PONDERADO_100">Sobre 100 ponderado</option>
              </select>
              <input type="number" id="txtOrdenDim" required min="1" max="20" value="1" placeholder="Orden"
                class="border border-slate-300 rounded-xl px-2 py-2 text-xs text-center">
              <label class="col-span-2 sm:col-span-3 inline-flex items-center gap-2 text-xs font-semibold text-slate-700 px-1">
                <input type="checkbox" id="chkExtraDim" class="accent-amber-600">
                <span>Es Extracurricular (+suma al promedio)</span>
              </label>
              <button type="submit" class="col-span-2 sm:col-span-3 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold py-2 rounded-xl">
                Guardar Dimensión
              </button>
            </form>
            <div id="listaDimensionesAdmin" class="space-y-1.5"></div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.4 Cursos y Días de Clase</h2>
            <form id="formCurso" class="space-y-2">
              <input type="hidden" id="hdnIdCurso">
              <div class="grid grid-cols-2 gap-2">
                <input type="text" id="txtNombreCurso" required placeholder="Curso (ej. 5TO A)"
                  class="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold">
                <input type="text" id="txtAreaCurso" required value="MATEMÁTICA" placeholder="Área"
                  class="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold">
              </div>
              <div id="contenedorDiasCurso" class="flex flex-wrap gap-1.5"></div>
              <button type="submit" class="w-full bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold py-2 rounded-xl">
                Guardar Curso
              </button>
            </form>
            <div id="listaCursosAdmin" class="space-y-1.5"></div>
          </div>

          <div class="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-xs font-extrabold uppercase tracking-wider text-indigo-950">5.5 Nómina de Estudiantes</h2>
              <div class="flex items-center gap-2">
                <span id="lblTotalEstudiantesCurso" class="text-[11px] font-bold text-slate-500">0 estudiantes</span>
                <button type="button" id="btnVaciarCurso" title="Quitar todos los estudiantes de este curso"
                  class="text-[11px] font-bold text-rose-600 hover:bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                  🗑️ Vaciar curso
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <select id="selectCursoEstudiantes" class="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"></select>
              <label class="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl cursor-pointer">
                📄 Importar PDF SIE
                <input type="file" id="filePdfSie" accept="application/pdf" class="hidden">
              </label>
            </div>

            <form id="formEstudianteIndividual" class="grid grid-cols-2 sm:grid-cols-6 gap-1.5">
              <input type="hidden" id="hdnIdEst">
              <input type="text" id="txtRudeEst" placeholder="Código RUDE"
                class="col-span-2 sm:col-span-2 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-mono">
              <input type="text" id="txtNombreEst" required placeholder="Apellidos y Nombres"
                class="col-span-2 sm:col-span-4 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
              <select id="selGeneroEst" class="border border-slate-300 rounded-xl px-2 py-1.5 text-xs font-bold">
                <option value="M">M</option>
                <option value="F">F</option>
              </select>
              <input type="text" id="txtCiEst" placeholder="CI (Portal)"
                class="sm:col-span-2 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
              <input type="date" id="txtNacEst" title="Fecha Nacimiento (Portal)"
                class="col-span-2 sm:col-span-3 border border-slate-300 rounded-xl px-2 py-1.5 text-xs">
              <button type="submit" class="col-span-2 sm:col-span-6 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-1.5 rounded-xl">
                Guardar Estudiante
              </button>
            </form>

            <div class="overflow-x-auto overflow-y-auto max-h-64 border border-slate-200 rounded-xl">
              <table class="w-full text-xs text-left">
                <thead class="bg-slate-100 text-slate-600 sticky top-0">
                  <tr>
                    <th class="py-1.5 px-2">#</th>
                    <th class="py-1.5 px-2">RUDE</th>
                    <th class="py-1.5 px-2">Apellidos y Nombres</th>
                    <th class="py-1.5 px-2 text-center">Gén.</th>
                    <th class="py-1.5 px-2">CI</th>
                    <th class="py-1.5 px-2">F. Nac.</th>
                    <th class="py-1.5 px-2 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody id="tbodyEstudiantesAdmin" class="divide-y divide-slate-100"></tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>

  <script type="module" src="./js/app.js"></script>
</body>
</html>
