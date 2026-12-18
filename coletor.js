// ===== Coletor do Control Tower =====
// Rode numa aba de https://envios.adminml.com (Console ou Snippet do DevTools).
(() => {
  const MODO_LOCAL = true; // true = copia JSON para colar/baixar; false = envia via postMessage
  const CT_URL = 'https://SEU-USUARIO.github.io/control-tower/';
  const SERVICE_CENTER = 'SSP34';
  const SITE_ID = 'MLB';
  const CICLOS_PADRAO = 'AM1, PM1, SD1';
  const AUTO_MIN = 10;

  const API_PLAN = '/logistics/routing/last-mile/v2/api';
  const API_MON = '/logistics/api/monitoring/get-routes-list';

  if (location.origin !== 'https://envios.adminml.com') {
    alert('Rode este código numa aba do envios.adminml.com');
    return;
  }
  if (!MODO_LOCAL && CT_URL.includes('SEU-USUARIO')) {
    alert('Troque o CT_URL no topo do código pelo endereço do seu Control Tower.');
    return;
  }
  const CT_ORIGIN = MODO_LOCAL ? '' : new URL(CT_URL).origin;

  document.getElementById('ct-coletor')?.remove();
  clearInterval(window.__ctTimer);

  const hojeISO = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };

  const css = {
    caixa: 'position:fixed;top:70px;right:20px;z-index:2147483647;width:290px;background:#131c33;color:#e6ebf5;border:1px solid #22304f;border-radius:14px;box-shadow:0 20px 50px -15px rgba(0,0,0,.6);font:13px system-ui,Segoe UI,sans-serif;padding:14px',
    topo: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px',
    x: 'cursor:pointer;color:#8a97b4;background:none;border:0;font-size:16px',
    lbl: 'display:block;color:#8a97b4;font-size:12px;margin-bottom:8px',
    inp: 'display:block;width:100%;box-sizing:border-box;margin-top:4px;background:#18233f;color:#e6ebf5;border:1px solid #22304f;border-radius:8px;padding:7px 9px;font:inherit',
    ck: 'display:flex;gap:6px;align-items:center;color:#e6ebf5;font-size:12px;margin-bottom:6px;cursor:pointer',
    b1: 'width:100%;border:0;border-radius:10px;padding:10px;cursor:pointer;margin-top:8px;background:linear-gradient(135deg,#6366f1,#06b6d4);color:#fff;font:inherit;font-weight:700',
    b2: 'width:100%;border:1px solid #22304f;border-radius:10px;padding:8px;cursor:pointer;margin-top:6px;background:#18233f;color:#e6ebf5;font:inherit',
    st: 'margin-top:10px;font-size:12px;color:#cbd5e1;min-height:16px;line-height:1.4',
    tm: 'font-size:11px;color:#8a97b4;margin-top:4px'
  };

  const p = document.createElement('div');
  p.id = 'ct-coletor';
  p.style.cssText = css.caixa;
  p.innerHTML = `
    <div style="${css.topo}"><b style="font-size:14px">📡 Control Tower</b><button id="ct-x" style="${css.x}">✖</button></div>
    <label style="${css.lbl}">Data do planejamento<input type="date" id="ct-data" style="${css.inp}"></label>
    <label style="${css.lbl}">Ciclos<input type="text" id="ct-ciclos" style="${css.inp}"></label>
    <label style="${css.ck}"><input type="checkbox" id="ct-plan" checked> Planejamento</label>
    <label style="${css.ck}"><input type="checkbox" id="ct-mon" checked> Monitoramento (${SERVICE_CENTER})</label>
    <label style="${css.ck}" id="ct-auto-lbl"><input type="checkbox" id="ct-auto"> Atualizar a cada ${AUTO_MIN} min</label>
    <button id="ct-go" style="${css.b1}">${MODO_LOCAL ? '⚡ Coletar e copiar JSON' : '⚡ Atualizar Control Tower'}</button>
    <button id="ct-copy" style="${css.b2}">📋 Copiar JSON</button>
    <button id="ct-json" style="${css.b2}">⬇️ Baixar JSON</button>
    <div id="ct-st" style="${css.st}">Pronto.</div>
    <div id="ct-tm" style="${css.tm}"></div>`;
  document.body.appendChild(p);

  const $ = (id) => document.getElementById(id);
  $('ct-data').value = hojeISO();
  $('ct-ciclos').value = CICLOS_PADRAO;
  if (MODO_LOCAL) $('ct-auto-lbl').style.display = 'none';
  const status = (t) => { $('ct-st').textContent = t; };

  async function api(url, opt = {}) {
    const r = await fetch(url, { ...opt, credentials: 'same-origin' });
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${url.split('?')[0]}`);
    return r.json();
  }

  function percorrer(v, fn) {
    if (!v || typeof v !== 'object') return;
    fn(v);
    for (const f of Object.values(v)) percorrer(f, fn);
  }

  function durMin(s) {
    const t = String(s ?? '').trim();
    let m = t.match(/^(\d+):(\d{1,2})(?::\d{1,2})?/);
    if (m) return (+m[1]) * 60 + (+m[2]);
    m = t.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i);
    if (m && (m[1] || m[2])) return (+m[1] || 0) * 60 + (+m[2] || 0);
    return null;
  }

  const num = (v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  };

  function dataRota(r) {
    const achados = [];
    percorrer(r, (o) => {
      for (const [k, v] of Object.entries(o)) {
        if (!/date|created|start|init|planned/i.test(k)) continue;
        if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) achados.push(new Date(v));
        else if (typeof v === 'number' && v > 1.6e12 && v < 2.2e12) achados.push(new Date(v));
      }
    });
    const ok = achados.filter((d) => !Number.isNaN(d.getTime()));
    if (!ok.length) return '';
    const d = new Date(Math.min(...ok));
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  async function coletarPlanejamento(data, ciclos) {
    const qs = new URLSearchParams({
      planificationDate: data,
      userDateTime: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    status(`⏳ Planejamento de ${data}...`);
    const plano = await api(`${API_PLAN}/planning/workflows-by-planification-date?${qs}`);

    const pedidos = new Map();
    percorrer(plano, (g) => {
      if (!Array.isArray(g.orders)) return;
      for (const o of g.orders) {
        if (typeof o?.name !== 'string' || !o.id) continue;
        const ciclo = o.name.trim().split(/[\s_-]/)[0];
        if (!ciclos.includes(ciclo)) continue;
        if (!pedidos.has(o.id)) pedidos.set(o.id, { ciclo, grupo: g.name || g.displayName || '', ids: new Map() });
        const reg = pedidos.get(o.id);
        percorrer(o, (it) => {
          if (!Array.isArray(it) && typeof it.id === 'string' && Number.isFinite(it.travelTimeHours)) {
            reg.ids.set(it.id, it.travelTimeHours);
          }
        });
      }
    });
    if (!pedidos.size) throw new Error(`Nenhum pedido ${ciclos.join('/')} no planejamento de ${data}.`);

    const out = [];
    let n = 0;
    for (const [orderId, ped] of pedidos) {
      status(`⏳ Planejamento: pedido ${++n}/${pedidos.size} (${ped.ciclo})`);
      if (!ped.ids.size) continue;
      const rotas = await api(`${API_PLAN}/routing-middleend/v2/order/routes/by-ids`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, routeIds: [...ped.ids.keys()] }),
      });
      const porId = new Map((Array.isArray(rotas) ? rotas : []).map((r) => [r.uuid, r]));
      for (const [id, horas] of ped.ids) {
        const r = porId.get(id);
        if (!r?.name) continue;
        const txt = r.summary?.parsedTravelTime ?? '';
        out.push({
          ciclo: ped.ciclo,
          grupo: ped.grupo,
          rota: r.name,
          orh: durMin(txt) ?? Math.round(horas * 60),
          orhTxt: String(txt),
        });
      }
    }
    out.sort((a, b) => a.ciclo.localeCompare(b.ciclo) || a.rota.localeCompare(b.rota, 'pt-BR', { numeric: true }));
    return out;
  }

  async function coletarMonitoramento() {
    const todas = [];
    for (let pg = 1; pg <= 50; pg++) {
      status(`⏳ Monitoramento: página ${pg} (${todas.length} rotas)`);
      const d = await api(API_MON, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          serviceCenterId: SERVICE_CENTER,
          page: pg,
          pageSize: 100,
          siteId: SITE_ID,
          order_by: 'packages_not_delivered',
        }),
      });
      const r = d.routes || [];
      todas.push(...r);
      if (r.length < 100) break;
    }
    return todas.map((r) => ({
      id: String(r.id ?? ''),
      dt: dataRota(r),
      cluster: String(r.cluster ?? ''),
      carrier: r.carrier ?? '',
      driver: r.driver?.driverName ?? '',
      placa: r.vehicle?.license ?? '',
      veiculo: r.vehicle?.description ?? '',
      ciclo: r.plannedRoute?.cycleName ?? '',
      ozh: num(r.timingData?.ozh),
      orh: num(r.timingData?.orh),
      spr: r.shipmentData?.spr ?? '',
      entregues: r.counters?.delivered ?? '',
      falhas: r.counters?.notDelivered ?? '',
      status: r.status ?? '',
    }));
  }

  let ctWin = null, ultimo = null, rodando = false, proxima = 0;

  async function copiarPacote() {
    if (!ultimo) return false;
    const txt = JSON.stringify(ultimo, null, 2);
    try { await navigator.clipboard.writeText(txt); return true; } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function abrirCT() {
    if (ctWin && !ctWin.closed) return ctWin;
    const w = window.open('', 'controlTower');
    if (!w) return null;
    let vazia = false;
    try { vazia = w.location.href === 'about:blank'; } catch { vazia = false; }
    if (vazia) w.location.href = CT_URL;
    ctWin = w;
    return w;
  }

  function enviar(pacote) {
    return new Promise((ok, falha) => {
      const id = Math.random().toString(36).slice(2);
      let tent = 0;
      const onMsg = (e) => {
        if (e.origin !== CT_ORIGIN || e.data?.tipo !== 'ct-recebido' || e.data.id !== id) return;
        limpar();
        ok();
      };
      const t = setInterval(() => {
        if (!ctWin || ctWin.closed) { limpar(); return falha(new Error('A aba do Control Tower foi fechada.')); }
        if (++tent > 60) { limpar(); return falha(new Error('O Control Tower não respondeu.')); }
        ctWin.postMessage({ ...pacote, id }, CT_ORIGIN);
      }, 500);
      function limpar() { clearInterval(t); window.removeEventListener('message', onMsg); }
      window.addEventListener('message', onMsg);
    });
  }

  async function atualizar(manual) {
    if (rodando) return;
    const querPlan = manual && $('ct-plan').checked;
    const querMon = $('ct-mon').checked;
    if (!querPlan && !querMon) return status('Marque pelo menos uma fonte.');

    if (!MODO_LOCAL) {
      if (manual) abrirCT();
      else if (!ctWin || ctWin.closed) { $('ct-auto').checked = false; return status('Aba fechada. Auto desligado.'); }
    }

    rodando = true;
    $('ct-go').disabled = true;
    $('ct-go').style.opacity = '.6';
    try {
      const data = $('ct-data').value || hojeISO();
      const ciclos = $('ct-ciclos').value.split(/[,;\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
      const pacote = {
        app: 'control-tower',
        tipo: 'ct-dados',
        versao: 2,
        sc: SERVICE_CENTER,
        data,
        coletadoEm: new Date().toISOString(),
      };
      if (querPlan) pacote.plan = await coletarPlanejamento(data, ciclos);
      if (querMon) pacote.mon = await coletarMonitoramento();
      ultimo = pacote;

      const resumo = [
        pacote.plan && `${pacote.plan.length} planejadas`,
        pacote.mon && `${pacote.mon.length} monitoramento`
      ].filter(Boolean).join(' · ');
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

      if (MODO_LOCAL) {
        const ok = await copiarPacote();
        status(ok ? `✅ ${resumo} (${hora}) · JSON copiado!` : `✅ ${resumo} (${hora}). Use "Copiar JSON".`);
      } else if (ctWin && !ctWin.closed) {
        status('⏳ Enviando ao Control Tower...');
        await enviar(pacote);
        status(`✅ ${resumo} (${hora})`);
      } else {
        status(`✅ ${resumo}. Pop-up bloqueado: use "Copiar JSON" ou "Baixar JSON".`);
      }
    } catch (e) {
      console.error(e);
      status('❌ ' + e.message);
    } finally {
      rodando = false;
      $('ct-go').disabled = false;
      $('ct-go').style.opacity = '1';
      proxima = Date.now() + AUTO_MIN * 60000;
    }
  }

  $('ct-go').onclick = () => atualizar(true);
  $('ct-copy').onclick = async () => {
    if (!ultimo) return status('Colete primeiro.');
    status(await copiarPacote() ? '📋 JSON copiado!' : '❌ Não consegui copiar.');
  };
  $('ct-x').onclick = () => { clearInterval(window.__ctTimer); p.remove(); };
  $('ct-auto').onchange = () => { proxima = Date.now() + AUTO_MIN * 60000; };
  $('ct-json').onclick = () => {
    if (!ultimo) return status('Colete primeiro.');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(ultimo, null, 2)], { type: 'application/json' }));
    a.download = `coleta_${ultimo.data}.json`;
    a.click();
  };

  window.__ctTimer = setInterval(() => {
    if (!$('ct-auto')) return clearInterval(window.__ctTimer);
    if (MODO_LOCAL || !$('ct-auto').checked) { $('ct-tm').textContent = ''; return; }
    const s = Math.max(0, Math.round((proxima - Date.now()) / 1000));
    $('ct-tm').textContent = `⏱️ Próxima em ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    if (s === 0 && !rodando) atualizar(false);
  }, 1000);
})();
