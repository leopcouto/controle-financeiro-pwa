import { db, seedIfEmpty, getActiveCategories, getOrCreateCategoryId } from "./db.js";

/** ====== Utilidades de data ====== **/
const CUTOFF_HOUR = 4;

function pad2(n){ return String(n).padStart(2, "0"); }

function fmtBRL(v){
  if (v === null || v === undefined) return "—";
  const num = Number(v);
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDateBR(d){
  return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()}`;
}

function fmtDateTimeBR(ts){
  const d = new Date(ts);
  return `${fmtDateBR(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseNumberPt(s){
  const t = (s || "").trim();
  if (!t) return NaN;
  // suporta 1.234,56
  if (t.includes(",") && t.includes(".")) {
    return Number(t.replaceAll(".", "").replace(",", "."));
  }
  return Number(t.replace(",", "."));
}

function parseDateInput(s){ // "DD/MM/AAAA"
  const t = (s || "").trim();
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (!m) return null;
  const dd = Number(m[1]), mm = Number(m[2]), yy = Number(m[3]);
  const d = new Date(yy, mm-1, dd, 12, 0, 0, 0);
  if (d.getFullYear() !== yy || d.getMonth() !== mm-1 || d.getDate() !== dd) return null;
  return d;
}

function parseDateTimeInput(s){ // "DD/MM/AAAA HH:MM"
  const t = (s || "").trim();
  if (!t) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const dd = Number(m[1]), mm = Number(m[2]), yy = Number(m[3]);
  const hh = Number(m[4]), mi = Number(m[5]);
  const d = new Date(yy, mm-1, dd, hh, mi, 0, 0);
  if (d.getFullYear() !== yy || d.getMonth() !== mm-1 || d.getDate() !== dd) return null;
  if (hh < 0 || hh > 23 || mi < 0 || mi > 59) return null;
  return d;
}

function opDateOf(ts){
  const d = new Date(ts - CUTOFF_HOUR*3600*1000);
  return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; // YYYY-MM-DD
}

function boundsForTab(tab, state){
  // retorna { startTs, endTs, label, opStartDate, opEndDateExclusive }
  if (tab === "diario"){
    const d = new Date(state.selDay.getFullYear(), state.selDay.getMonth(), state.selDay.getDate(), CUTOFF_HOUR, 0, 0, 0);
    const startTs = d.getTime();
    const endTs = startTs + 24*3600*1000;
    return {
      startTs, endTs,
      label: fmtDateBR(state.selDay),
      opStartDate: opDateOf(startTs),
      opEndDateExclusive: opDateOf(endTs),
    };
  }

  if (tab === "semanal"){
    const anchor = state.selAnchor;
    const wd = anchor.getDay(); // 0=dom .. 1=seg
    const mondayOffset = (wd === 0) ? -6 : (1 - wd);
    const mon = new Date(anchor);
    mon.setDate(anchor.getDate() + mondayOffset);
    const start = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate(), CUTOFF_HOUR, 0, 0, 0);
    const startTs = start.getTime();
    const endTs = startTs + 7*24*3600*1000;
    const label = `Semana (${fmtDateBR(mon)} – ${fmtDateBR(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate()+6))})`;
    return {
      startTs, endTs, label,
      opStartDate: opDateOf(startTs),
      opEndDateExclusive: opDateOf(endTs),
    };
  }

  if (tab === "mensal"){
    const a = state.selAnchor;
    const first = new Date(a.getFullYear(), a.getMonth(), 1, CUTOFF_HOUR, 0, 0, 0);
    const next = new Date(a.getFullYear(), a.getMonth()+1, 1, CUTOFF_HOUR, 0, 0, 0);
    return {
      startTs: first.getTime(),
      endTs: next.getTime(),
      label: `${pad2(a.getMonth()+1)}/${a.getFullYear()}`,
      opStartDate: opDateOf(first.getTime()),
      opEndDateExclusive: opDateOf(next.getTime()),
    };
  }

  // resumo (intervalo por dias operacionais inteiros)
  const d1 = state.selRangeStart;
  const d2 = state.selRangeEnd;
  const start = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate(), CUTOFF_HOUR, 0, 0, 0);
  const end = new Date(d2.getFullYear(), d2.getMonth(), d2.getDate()+1, CUTOFF_HOUR, 0, 0, 0);
  return {
    startTs: start.getTime(),
    endTs: end.getTime(),
    label: `${fmtDateBR(d1)} – ${fmtDateBR(d2)}`,
    opStartDate: opDateOf(start.getTime()),
    opEndDateExclusive: opDateOf(end.getTime()),
  };
}

/** ====== Estado ====== **/
const state = {
  tab: "diario",
  selDay: new Date(),
  selAnchor: new Date(),
  selRangeStart: new Date(),
  selRangeEnd: new Date(),
};

function setTab(tab){
  state.tab = tab;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("is-active", b.dataset.tab === tab));
  refresh();
}
function shiftPeriod(step){
  if (state.tab === "diario"){
    const d = new Date(state.selDay);
    d.setDate(d.getDate() + step);
    state.selDay = d;
    refresh();
    return;
  }

  if (state.tab === "semanal"){
    const d = new Date(state.selAnchor);
    d.setDate(d.getDate() + (7 * step));
    state.selAnchor = d;
    refresh();
    return;
  }

  if (state.tab === "mensal"){
    const d = new Date(state.selAnchor);
    d.setMonth(d.getMonth() + step);
    state.selAnchor = d;
    refresh();
    return;
  }

  if (state.tab === "resumo"){
    const d1 = new Date(state.selRangeStart);
    const d2 = new Date(state.selRangeEnd);
    const diffDays = Math.round((d2 - d1) / (24 * 3600 * 1000)) + 1;

    d1.setDate(d1.getDate() + (diffDays * step));
    d2.setDate(d2.getDate() + (diffDays * step));

    state.selRangeStart = d1;
    state.selRangeEnd = d2;
    refresh();
  }
}

btnPrevPeriod.addEventListener("click", () => shiftPeriod(-1));
btnNextPeriod.addEventListener("click", () => shiftPeriod(1));

/** ====== Modal helper ====== **/
const modal = document.getElementById("modal");
const modalTitle = document.getElementById("modalTitle");
const modalBody = document.getElementById("modalBody");
const modalActions = document.getElementById("modalActions");

function openModal(title, bodyNode, actions){
  modalTitle.textContent = title;
  modalBody.innerHTML = "";
  modalBody.appendChild(bodyNode);
  modalActions.innerHTML = "";
  for (const a of actions) modalActions.appendChild(a);
  modal.classList.remove("hidden");
}

function closeModal(){
  modal.classList.add("hidden");
}

modal.addEventListener("click", (e) => {
  const t = e.target;
  if (t && t.dataset && t.dataset.close === "1") closeModal();
});

/** ====== UI render ====== **/
const btnPeriod = document.getElementById("btnPeriod");
const btnPrevPeriod = document.getElementById("btnPrevPeriod");
const btnNextPeriod = document.getElementById("btnNextPeriod");
const dayState = document.getElementById("dayState");
const vGanhos = document.getElementById("vGanhos");
const vGastos = document.getElementById("vGastos");
const vSaldo = document.getElementById("vSaldo");
const catList = document.getElementById("catList");
const calcList = document.getElementById("calcList");


async function refresh(){
  const b = boundsForTab(state.tab, state);
  btnPeriod.textContent = `${b.label}  ▾`;

  // gastos e categorias
  const expenses = await db.expenses
    .where("ts").between(b.startTs, b.endTs, true, false)
    .toArray();

  const totalGastos = expenses.reduce((acc, x) => acc + Number(x.value || 0), 0);

  // somas por categoria
  const cats = await db.categories.toArray();
  const catMap = new Map(cats.map(c => [c.id, c.name]));
  const sums = new Map();
  for (const e of expenses){
    const name = catMap.get(e.categoryId) || "Sem categoria";
    sums.set(e.categoryId, (sums.get(e.categoryId) || 0) + Number(e.value || 0));
  }
  const catRows = [...sums.entries()]
    .map(([categoryId, total]) => ({ categoryId, name: catMap.get(categoryId) || "Sem categoria", total }))
    .filter(x => x.total > 0.000001)
    .sort((a,b) => b.total - a.total || a.name.localeCompare(b.name));

  // litros do período (sempre)
  const fuelings = await db.fuelings
    .where("ts").between(b.startTs, b.endTs, true, false)
    .toArray();
  const litrosTotal = fuelings.reduce((acc, f) => acc + Number(f.liters || 0), 0);

  // ganhos + km total: somente dias finalizados no intervalo de opDate
  const daysFin = await db.days
    .where("opDate").between(b.opStartDate, b.opEndDateExclusive, true, false)
    .filter(d => d.state === "finalizado")
    .toArray();

  let ganhosTotal = 0;
  let kmTotal = 0;

  for (const d of daysFin){
    ganhosTotal += Number(d.cash || 0) + Number(d.app || 0) + Number(d.pix || 0);
    if (d.kmStart != null && d.kmEnd != null) kmTotal += (Number(d.kmEnd) - Number(d.kmStart));
  }

  // combustível e aluguel para custo/km
  const combTotal = catRows.find(x => x.name.toLowerCase() === "combustível" || x.name.toLowerCase() === "combustivel")?.total || 0;
  const alugTotal = catRows.find(x => x.name.toLowerCase() === "aluguel")?.total || 0;

  // totais
  vGastos.textContent = fmtBRL(totalGastos);

  if (ganhosTotal > 0){
    vGanhos.textContent = fmtBRL(ganhosTotal);
    vSaldo.textContent = `Saldo: ${fmtBRL(ganhosTotal - totalGastos)}`;
  } else {
    vGanhos.textContent = "—";
    vSaldo.textContent = "Saldo: —";
  }

  // tabela categorias
  catList.innerHTML = "";
  if (catRows.length === 0){
    const div = document.createElement("div");
    div.className = "small";
    div.textContent = "—";
    catList.appendChild(div);
  } else {
    for (const r of catRows){
      const row = document.createElement("div");
      row.className = "table-row";
      row.innerHTML = `<div>${escapeHtml(r.name)}</div><div class="right">${escapeHtml(fmtBRL(r.total))}</div>`;
      row.addEventListener("click", () => openCategoryDetails(r.categoryId, r.name, b.startTs, b.endTs));
      catList.appendChild(row);
    }
  }

  // cálculos
  const calc = [];
  calc.push({ k: "Km total", v: kmTotal > 0 ? `${kmTotal.toFixed(1)} km` : "—" });
  calc.push({ k: "Litros total", v: litrosTotal > 0 ? `${litrosTotal.toFixed(2)} L` : "—" });

  const media = (kmTotal > 0 && litrosTotal > 0) ? (kmTotal / litrosTotal) : null;
  calc.push({ k: "Média", v: media != null ? `${media.toFixed(2)} km/L` : "—" });

  const gpk = (kmTotal > 0 && ganhosTotal > 0) ? (ganhosTotal / kmTotal) : null;
  calc.push({ k: "Ganhos por km", v: gpk != null ? `${fmtBRL(gpk)}/km` : "—" });

  const cpk = (kmTotal > 0) ? ((combTotal + alugTotal) / kmTotal) : null;
  calc.push({ k: "Custo por km", v: cpk != null ? `${fmtBRL(cpk)}/km` : "—" });

  calcList.innerHTML = "";
  for (const it of calc){
    const div = document.createElement("div");
    div.className = "calc-item";
    div.innerHTML = `<div class="k">${escapeHtml(it.k)}</div><div class="v">${escapeHtml(it.v)}</div>`;
    calcList.appendChild(div);
  }

  // estado do dia (só no diário)
  if (state.tab === "diario"){
    const op = opDateOf(b.startTs);
    const dia = await db.days.where("opDate").equals(op).first();
    if (!dia){
      dayState.textContent = "Dia não iniciado";
    } else if (dia.state === "em_andamento"){
      dayState.textContent = `Em andamento (km inicial: ${dia.kmStart ?? "—"})`;
    } else if (dia.state === "pausado"){
      dayState.textContent = "Pausado";
    } else if (dia.state === "finalizado"){
      const delta = (dia.kmStart != null && dia.kmEnd != null) ? (Number(dia.kmEnd)-Number(dia.kmStart)).toFixed(1) : "—";
      dayState.textContent = `Finalizado (Δ ${delta} km)`;
    } else {
      dayState.textContent = dia.state || "";
    }
  } else {
    dayState.textContent = "";
  }
}

function escapeHtml(s){
  return String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}

function buildMonthWeeks(anchorDate){
  const year = anchorDate.getFullYear();
  const month = anchorDate.getMonth();

  const firstDay = new Date(year, month, 1, 12, 0, 0, 0);
  const lastDay = new Date(year, month + 1, 0, 12, 0, 0, 0);

  // achar a segunda da semana do primeiro dia do mês
  const firstWeekDay = firstDay.getDay(); // 0=dom
  const mondayOffset = (firstWeekDay === 0) ? -6 : (1 - firstWeekDay);
  let currentStart = new Date(firstDay);
  currentStart.setDate(firstDay.getDate() + mondayOffset);

  const weeks = [];

  while (currentStart <= lastDay || weeks.length === 0){
    const currentEnd = new Date(currentStart);
    currentEnd.setDate(currentStart.getDate() + 6);

    weeks.push({
      start: new Date(currentStart),
      end: new Date(currentEnd)
    });

    currentStart = new Date(currentStart);
    currentStart.setDate(currentStart.getDate() + 7);

    if (currentStart.getMonth() > month && currentStart.getFullYear() >= year && currentStart > lastDay){
      break;
    }
  }

  return weeks;
}

/** ====== Period picker ====== **/
btnPeriod.addEventListener("click", () => {
  const body = document.createElement("div");
  body.className = "field";

  if (state.tab === "diario"){
    body.innerHTML = `
      <div class="label">Selecionar dia (DD/MM/AAAA)</div>
      <input class="input" id="pDate" placeholder="02/03/2026" value="${fmtDateBR(state.selDay)}" />
      <div class="small">O diário usa o dia operacional (04:00 → 04:00).</div>
    `;

    const btnOk = mkBtn("OK", "ok", async () => {
      const v = document.getElementById("pDate").value;
      const d = parseDateInput(v);
      if (!d) return alert("Data inválida. Use DD/MM/AAAA.");
      state.selDay = d;
      closeModal();
      await refresh();
    });

    openModal("Selecionar dia", body, [mkBtn("Cancelar", null, closeModal), btnOk]);
    return;
  }

  if (state.tab === "mensal"){
    const currentMonth = `${state.selAnchor.getFullYear()}-${pad2(state.selAnchor.getMonth() + 1)}`;

    body.innerHTML = `
      <div class="label">Selecionar mês</div>
      <input class="input" id="pMonth" type="month" value="${currentMonth}" />
    `;

    const btnOk = mkBtn("OK", "ok", async () => {
      const v = document.getElementById("pMonth").value; // yyyy-mm
      if (!v) return alert("Selecione um mês.");
      const [yy, mm] = v.split("-").map(Number);
      state.selAnchor = new Date(yy, mm - 1, 1, 12, 0, 0, 0);
      closeModal();
      await refresh();
    });

    openModal("Selecionar mês", body, [mkBtn("Cancelar", null, closeModal), btnOk]);
    return;
  }

  if (state.tab === "semanal"){
    const weeks = buildMonthWeeks(state.selAnchor);

    body.innerHTML = `
      <div class="label">Semanas do mês</div>
      <select class="input" id="pWeek"></select>
      <div class="small">Cada opção mostra o intervalo de segunda a domingo.</div>
    `;

    const sel = body.querySelector("#pWeek");
    weeks.forEach((w, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = `${fmtDateBR(w.start)} - ${fmtDateBR(w.end)}`;
      sel.appendChild(opt);
    });

    // tentar selecionar a semana atual da âncora
    const currentIdx = weeks.findIndex(w => state.selAnchor >= w.start && state.selAnchor <= w.end);
    if (currentIdx >= 0) sel.value = String(currentIdx);

    const btnOk = mkBtn("OK", "ok", async () => {
      const idx = Number(sel.value);
      const chosen = weeks[idx];
      if (!chosen) return alert("Selecione uma semana.");
      state.selAnchor = new Date(chosen.start);
      closeModal();
      await refresh();
    });

    openModal("Selecionar semana", body, [mkBtn("Cancelar", null, closeModal), btnOk]);
    return;
  }

  // resumo
  body.innerHTML = `
    <div class="label">Data início (DD/MM/AAAA)</div>
    <input class="input" id="pStart" value="${fmtDateBR(state.selRangeStart)}" />
    <div class="label">Data fim (DD/MM/AAAA)</div>
    <input class="input" id="pEnd" value="${fmtDateBR(state.selRangeEnd)}" />
  `;

  const btnOk = mkBtn("OK", "ok", async () => {
    const d1 = parseDateInput(document.getElementById("pStart").value);
    const d2 = parseDateInput(document.getElementById("pEnd").value);
    if (!d1 || !d2) return alert("Datas inválidas.");
    if (d2 < d1) return alert("Fim deve ser >= início.");
    state.selRangeStart = d1;
    state.selRangeEnd = d2;
    closeModal();
    await refresh();
  });

  openModal("Selecionar período", body, [mkBtn("Cancelar", null, closeModal), btnOk]);
});

/** ====== Ações ====== **/
document.getElementById("btnAddExpense").addEventListener("click", openAddExpense);
document.getElementById("btnFuel").addEventListener("click", openFuel);
document.getElementById("btnStartDay").addEventListener("click", openStartDay);
document.getElementById("btnPauseFinish").addEventListener("click", openPauseFinish);

async function openAddExpense(){
  const cats = await getActiveCategories();

  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Categoria</div>
    <select id="eCat"></select>
    <button class="btn" type="button" id="eNewCat">+ Nova categoria</button>

    <div class="label">Valor</div>
    <input class="input" id="eVal" placeholder="25,50" />

    <div class="label">Data/Hora (opcional)</div>
    <input class="input" id="eDt" placeholder="DD/MM/AAAA HH:MM" />
    <div class="small">Se vazio, usa agora. A data operacional considera corte 04:00.</div>

    <div class="label">Descrição (opcional)</div>
    <input class="input" id="eDesc" placeholder="ex: almoço" />
  `;

  const sel = body.querySelector("#eCat");
  for (const c of cats){
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.name;
    sel.appendChild(opt);
  }

  body.querySelector("#eNewCat").addEventListener("click", async () => {
    const name = prompt("Nome da nova categoria:");
    if (!name) return;
    const id = await getOrCreateCategoryId(name);
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = name.trim();
    sel.appendChild(opt);
    sel.value = String(id);
  });

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const val = parseNumberPt(body.querySelector("#eVal").value);
    if (!Number.isFinite(val) || val <= 0) return alert("Valor inválido.");
    const catId = Number(sel.value);
    if (!catId) return alert("Selecione categoria.");

    const dtStr = body.querySelector("#eDt").value.trim();
    const ts = dtStr ? (parseDateTimeInput(dtStr)?.getTime()) : Date.now();
    if (!ts) return alert("Data/Hora inválida. Use DD/MM/AAAA HH:MM.");
    const desc = body.querySelector("#eDesc").value.trim();

    await db.expenses.add({
      ts,
      opDate: opDateOf(ts),
      value: val,
      categoryId: catId,
      desc: desc || null,
      source: "manual"
    });

    closeModal();
    await refresh();
  });

  openModal("Lançar gasto", body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

async function openFuel(){
  // abastecer: cria fueling + gasto combustível vinculado
  const combId = await getOrCreateCategoryId("Combustível");

  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Km rodados</div>
    <input class="input" id="fKm" placeholder="120" />

    <div class="label">Litros</div>
    <input class="input" id="fL" placeholder="20,5" />

    <div class="label">Valor (R$)</div>
    <input class="input" id="fV" placeholder="120,00" />

    <div class="label">Data/Hora (opcional)</div>
    <input class="input" id="fDt" placeholder="DD/MM/AAAA HH:MM" />
  `;

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const km = parseNumberPt(body.querySelector("#fKm").value);
    const liters = parseNumberPt(body.querySelector("#fL").value);
    const value = parseNumberPt(body.querySelector("#fV").value);
    if (!Number.isFinite(km) || km <= 0) return alert("Km inválido.");
    if (!Number.isFinite(liters) || liters <= 0) return alert("Litros inválido.");
    if (!Number.isFinite(value) || value <= 0) return alert("Valor inválido.");

    const dtStr = body.querySelector("#fDt").value.trim();
    const ts = dtStr ? (parseDateTimeInput(dtStr)?.getTime()) : Date.now();
    if (!ts) return alert("Data/Hora inválida.");

    const expenseId = await db.expenses.add({
      ts,
      opDate: opDateOf(ts),
      value,
      categoryId: combId,
      desc: "Abastecimento",
      source: "fuel"
    });

    await db.fuelings.add({
      ts,
      opDate: opDateOf(ts),
      kmDriven: km,
      liters,
      value,
      expenseId
    });

    closeModal();
    await refresh();
  });

  openModal("Abastecer", body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

async function openStartDay(){
  if (state.tab !== "diario") return alert("Controle de jornada fica na aba Diário.");

  const b = boundsForTab("diario", state);
  const op = opDateOf(b.startTs);
  const existing = await db.days.where("opDate").equals(op).first();

  if (existing && (existing.state === "em_andamento" || existing.state === "pausado")){
    return alert("Dia já iniciado.");
  }

  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Km inicial</div>
    <input class="input" id="dKm" placeholder="123456" />
    <div class="small">O início usa o “dia operacional” selecionado (04:00→04:00).</div>
  `;

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const km = parseNumberPt(body.querySelector("#dKm").value);
    if (!Number.isFinite(km) || km < 0) return alert("Km inicial inválido.");

    const now = Date.now();

    if (existing){
      await db.days.update(existing.id, {
        startTs: now,
        kmStart: km,
        state: "em_andamento",
        endTs: null,
        kmEnd: null,
        cash: null, app: null, pix: null
      });
    } else {
      await db.days.add({
        opDate: op,
        startTs: now,
        endTs: null,
        kmStart: km,
        kmEnd: null,
        cash: null, app: null, pix: null,
        state: "em_andamento"
      });
    }

    closeModal();
    await refresh();
  });

  openModal(`Iniciar dia (${fmtDateBR(state.selDay)})`, body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

async function openPauseFinish(){
  if (state.tab !== "diario") return alert("Controle de jornada fica na aba Diário.");

  const b = boundsForTab("diario", state);
  const op = opDateOf(b.startTs);
  const dia = await db.days.where("opDate").equals(op).first();
  if (!dia) return alert("Dia não iniciado.");

  if (dia.state === "finalizado"){
    return openFinishedActions(dia);
  }

  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="small">Estado atual: <b>${dia.state}</b></div>
  `;

  const actions = [mkBtn("Cancelar", null, closeModal)];

  if (dia.state === "em_andamento"){
    actions.push(mkBtn("Pausar", null, async () => {
      await db.pauses.add({ dayId: dia.id, pauseTs: Date.now(), resumeTs: null });
      await db.days.update(dia.id, { state: "pausado" });
      closeModal(); await refresh();
    }));
    actions.push(mkBtn("Finalizar", "ok", async () => { closeModal(); openFinishForm(dia); }));
  } else {
    actions.push(mkBtn("Retomar", null, async () => {
      const last = await db.pauses.where("dayId").equals(dia.id).reverse().sortBy("id");
      const open = last.find(p => p.resumeTs == null);
      if (open) await db.pauses.update(open.id, { resumeTs: Date.now() });
      await db.days.update(dia.id, { state: "em_andamento" });
      closeModal(); await refresh();
    }));
    actions.push(mkBtn("Finalizar", "ok", async () => { closeModal(); openFinishForm(dia); }));
  }

  openModal("Pausar / Finalizar", body, actions);
}

function openFinishForm(dia){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Ganhos dinheiro</div>
    <input class="input" id="gCash" value="0" />

    <div class="label">Ganhos app</div>
    <input class="input" id="gApp" value="0" />

    <div class="label">Ganhos pix</div>
    <input class="input" id="gPix" value="0" />

    <hr class="sep"/>

    <div class="label">Km final</div>
    <input class="input" id="gKmEnd" placeholder="123789" />
  `;

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const cash = parseNumberPt(body.querySelector("#gCash").value);
    const app = parseNumberPt(body.querySelector("#gApp").value);
    const pix = parseNumberPt(body.querySelector("#gPix").value);
    const kmEnd = parseNumberPt(body.querySelector("#gKmEnd").value);

    if (![cash, app, pix, kmEnd].every(Number.isFinite)) return alert("Valores inválidos.");
    if (cash < 0 || app < 0 || pix < 0) return alert("Ganhos não podem ser negativos.");
    if (dia.kmStart == null) return alert("Km inicial ausente.");
    if (kmEnd < Number(dia.kmStart)) return alert("Km final deve ser >= km inicial.");

    // Fecha pausa aberta se existir
    const pauses = await db.pauses.where("dayId").equals(dia.id).toArray();
    const open = pauses.find(p => p.resumeTs == null);
    if (open) await db.pauses.update(open.id, { resumeTs: Date.now() });

    await db.days.update(dia.id, {
      endTs: Date.now(),
      kmEnd,
      cash, app, pix,
      state: "finalizado"
    });

    closeModal();
    await refresh();
  });

  openModal("Finalizar dia", body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

function openFinishedActions(dia){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="small">Dia finalizado.</div>
    <div class="small">Você pode editar finalização ou reabrir.</div>
  `;
  openModal("Dia finalizado", body, [
    mkBtn("Fechar", null, closeModal),
    mkBtn("Editar finalização", null, () => { closeModal(); openEditFinish(dia); }),
    mkBtn("Reabrir dia", "danger", async () => {
      if (!confirm("Reabrir remove ganhos e km final até finalizar novamente. Continuar?")) return;
      await db.days.update(dia.id, {
        endTs: null, kmEnd: null,
        cash: null, app: null, pix: null,
        state: "em_andamento"
      });
      closeModal();
      await refresh();
    })
  ]);
}

function openEditFinish(dia){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Ganhos dinheiro</div>
    <input class="input" id="eCash" value="${dia.cash ?? 0}" />
    <div class="label">Ganhos app</div>
    <input class="input" id="eApp" value="${dia.app ?? 0}" />
    <div class="label">Ganhos pix</div>
    <input class="input" id="ePix" value="${dia.pix ?? 0}" />
    <hr class="sep"/>
    <div class="label">Km final</div>
    <input class="input" id="eKmEnd" value="${dia.kmEnd ?? ""}" />
  `;
  const btnSave = mkBtn("Salvar", "ok", async () => {
    const cash = parseNumberPt(body.querySelector("#eCash").value);
    const app = parseNumberPt(body.querySelector("#eApp").value);
    const pix = parseNumberPt(body.querySelector("#ePix").value);
    const kmEnd = parseNumberPt(body.querySelector("#eKmEnd").value);
    if (![cash, app, pix, kmEnd].every(Number.isFinite)) return alert("Valores inválidos.");
    if (cash < 0 || app < 0 || pix < 0) return alert("Ganhos não podem ser negativos.");
    if (dia.kmStart == null) return alert("Km inicial ausente.");
    if (kmEnd < Number(dia.kmStart)) return alert("Km final deve ser >= km inicial.");

    await db.days.update(dia.id, { cash, app, pix, kmEnd, state: "finalizado" });
    closeModal(); await refresh();
  });

  openModal("Editar finalização", body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

/** ====== Detalhes por categoria (lista + editar/excluir) ====== **/
async function openCategoryDetails(categoryId, categoryName, startTs, endTs){
  const expenses = await db.expenses
    .where("ts").between(startTs, endTs, true, false)
    .filter(e => e.categoryId === categoryId)
    .reverse()
    .sortBy("ts");

  const body = document.createElement("div");
  body.className = "list";

  if (expenses.length === 0){
    const it = document.createElement("div");
    it.className = "small";
    it.textContent = "—";
    body.appendChild(it);
  } else {
    for (const e of expenses){
      const item = document.createElement("div");
      item.className = "list-item";

      const title = document.createElement("div");
      title.className = "list-title";
      title.textContent = `${fmtBRL(e.value)}  (${e.source || "manual"})`;

      const sub = document.createElement("div");
      sub.className = "list-sub";
      sub.textContent = `${fmtDateTimeBR(e.ts)}${e.desc ? " | " + e.desc : ""}`;

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const btnEdit = mkBtn("Editar", null, async () => {
        closeModal();
        const fueling = await db.fuelings.where("expenseId").equals(e.id).first();
        if (fueling) openEditFuel(fueling, e);
        else openEditExpense(e);
      });

      const btnDel = mkBtn("Excluir", "danger", async () => {
        const fueling = await db.fuelings.where("expenseId").equals(e.id).first();
        if (fueling){
          alert("Este gasto é vinculado a um abastecimento. Exclua pelo registro de abastecimento (Editar).");
          return;
        }
        if (!confirm("Excluir este gasto?")) return;
        await db.expenses.delete(e.id);
        closeModal();
        await refresh();
        openCategoryDetails(categoryId, categoryName, startTs, endTs);
      });

      actions.appendChild(btnEdit);
      actions.appendChild(btnDel);

      item.appendChild(title);
      item.appendChild(sub);
      item.appendChild(actions);
      body.appendChild(item);
    }
  }

  openModal(`Categoria: ${categoryName}`, body, [mkBtn("Fechar", null, closeModal)]);
}

function openEditExpense(exp){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Valor</div>
    <input class="input" id="xVal" value="${String(exp.value).replace(".", ",")}" />

    <div class="label">Data/Hora</div>
    <input class="input" id="xDt" value="${fmtDateTimeBR(exp.ts)}" />

    <div class="label">Descrição</div>
    <input class="input" id="xDesc" value="${exp.desc ?? ""}" />

    <div class="small">Para mudar categoria, exclua e lance novamente (MVP). Posso adicionar troca de categoria depois.</div>
  `;

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const val = parseNumberPt(body.querySelector("#xVal").value);
    const dt = parseDateTimeInput(body.querySelector("#xDt").value);
    if (!Number.isFinite(val) || val <= 0) return alert("Valor inválido.");
    if (!dt) return alert("Data/Hora inválida.");
    const ts = dt.getTime();
    await db.expenses.update(exp.id, {
      value: val,
      ts,
      opDate: opDateOf(ts),
      desc: body.querySelector("#xDesc").value.trim() || null
    });
    closeModal();
    await refresh();
  });

  openModal(`Editar gasto #${exp.id}`, body, [mkBtn("Cancelar", null, closeModal), btnSave]);
}

function openEditFuel(fuel, exp){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="label">Km rodados</div>
    <input class="input" id="yKm" value="${String(fuel.kmDriven).replace(".", ",")}" />
    <div class="label">Litros</div>
    <input class="input" id="yL" value="${String(fuel.liters).replace(".", ",")}" />
    <div class="label">Valor</div>
    <input class="input" id="yV" value="${String(fuel.value).replace(".", ",")}" />
    <div class="label">Data/Hora</div>
    <input class="input" id="yDt" value="${fmtDateTimeBR(fuel.ts)}" />
  `;

  const btnSave = mkBtn("Salvar", "ok", async () => {
    const km = parseNumberPt(body.querySelector("#yKm").value);
    const liters = parseNumberPt(body.querySelector("#yL").value);
    const value = parseNumberPt(body.querySelector("#yV").value);
    const dt = parseDateTimeInput(body.querySelector("#yDt").value);
    if (!Number.isFinite(km) || km <= 0) return alert("Km inválido.");
    if (!Number.isFinite(liters) || liters <= 0) return alert("Litros inválido.");
    if (!Number.isFinite(value) || value <= 0) return alert("Valor inválido.");
    if (!dt) return alert("Data/Hora inválida.");

    const ts = dt.getTime();
    const opDate = opDateOf(ts);

    await db.fuelings.update(fuel.id, { kmDriven: km, liters, value, ts, opDate });
    await db.expenses.update(exp.id, { value, ts, opDate });

    closeModal();
    await refresh();
  });

  const btnDelete = mkBtn("Excluir", "danger", async () => {
    if (!confirm("Excluir abastecimento? (remove também o gasto combustível)")) return;
    await db.fuelings.delete(fuel.id);
    await db.expenses.delete(exp.id);
    closeModal();
    await refresh();
  });

  openModal(`Editar abastecimento #${fuel.id}`, body, [mkBtn("Cancelar", null, closeModal), btnDelete, btnSave]);
}

/** ====== Backup (export/import) ====== **/
document.getElementById("btnMenu").addEventListener("click", openBackup);

function openBackup(){
  const body = document.createElement("div");
  body.className = "field";
  body.innerHTML = `
    <div class="small">Backup é um arquivo JSON com tudo do app (categorias, gastos, abastecimentos, dias e pausas).</div>
    <button class="btn" id="btnExport" type="button">Exportar backup</button>
    <div class="label">Importar backup</div>
    <input class="input" id="fileImport" type="file" accept="application/json" />
    <div class="small">Importar substitui o banco atual.</div>
  `;

  body.querySelector("#btnExport").addEventListener("click", exportBackup);
  body.querySelector("#fileImport").addEventListener("change", importBackup);

  openModal("Backup", body, [mkBtn("Fechar", null, closeModal)]);
}

async function exportBackup(){
  const data = {
    version: 1,
    exportedAt: Date.now(),
    categories: await db.categories.toArray(),
    expenses: await db.expenses.toArray(),
    fuelings: await db.fuelings.toArray(),
    days: await db.days.toArray(),
    pauses: await db.pauses.toArray(),
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `backup-controle-financeiro-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function importBackup(ev){
  const file = ev.target.files?.[0];
  if (!file) return;
  if (!confirm("Importar backup vai SUBSTITUIR seus dados atuais. Continuar?")) return;

  const text = await file.text();
  let data;
  try { data = JSON.parse(text); } catch { return alert("JSON inválido."); }

  if (!data || data.version !== 1) return alert("Backup incompatível.");

  await db.transaction("rw", db.categories, db.expenses, db.fuelings, db.days, db.pauses, async () => {
    await db.categories.clear();
    await db.expenses.clear();
    await db.fuelings.clear();
    await db.days.clear();
    await db.pauses.clear();

    await db.categories.bulkAdd(data.categories || []);
    await db.expenses.bulkAdd(data.expenses || []);
    await db.fuelings.bulkAdd(data.fuelings || []);
    await db.days.bulkAdd(data.days || []);
    await db.pauses.bulkAdd(data.pauses || []);
  });

  alert("Backup importado com sucesso.");
  closeModal();
  await refresh();
}

/** ====== Helpers ====== **/
function mkBtn(text, kind, onClick){
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn" + (kind ? ` ${kind}` : "");
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

/** ====== Init ====== **/
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => setTab(btn.dataset.tab));
});

(async function init(){
  // normaliza seleção inicial (hoje)
  const now = new Date();
  state.selDay = now;
  state.selAnchor = now;
  state.selRangeStart = now;
  state.selRangeEnd = now;

  await seedIfEmpty();
  await refresh();
})();