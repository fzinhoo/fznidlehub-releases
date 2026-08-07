
    (() => {
      if (window.__FZN_POKEDEX_V8__) return true;

      const LOGO = __FZN_LOGO_JSON__;
      const CORE = window.__FZN_POKEMON_ANALYSIS_CORE__;
      if (!CORE) return false;

      const {
        QUALITY_LABELS,
        normalize,
        parsePokemonText,
        parseCaptureText,
        parseCaptureLogRowText,
        captureSemanticKey
      } = CORE;
      if (!parseCaptureLogRowText || !captureSemanticKey) {
        return false;
      }
      window.__FZN_POKEDEX_V8__ = true;
      const CAPTURE_STORAGE_KEY = 'fzn-pokemon-capture-log-v1';
      const CAPTURE_LOG_LIMIT = 500;
      const state = {
        current: null,
        comparison: null,
        open: false,
        tab: 'reader',
        captures: [],
        captureSyncing: false,
        captureLastSyncAt: 0,
        captureSyncMessage: 'Aguardando sincronização manual.',
        captureFilter: {
          variant: 'all',
          quality: 'all',
          search: ''
        }
      };

      const slugify = (value) =>
        normalize(value)
          .toLowerCase()
          .replace(/[^a-z0-9 -]/g, '')
          .replace(/\s+/g, '-');

      const escapeHtml = (value) =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;');

      const style = document.createElement('style');
      style.id = 'fzn-pokedex-style';
      style.textContent = `
        #fzn-pokedex-launcher {
          position: fixed; right: 18px; top: 18px; z-index: 2147483645;
          width: 48px; height: 48px; border: 1px solid rgba(91,140,255,.8);
          border-radius: 14px; background: linear-gradient(145deg,#5b8cff,#365eb6);
          box-shadow: 0 12px 32px rgba(0,0,0,.55),0 0 20px rgba(91,140,255,.28);
          display: grid; place-items: center; cursor: pointer; color: white;
          font: 800 14px/1 Inter,'Segoe UI',sans-serif;
        }
        #fzn-pokedex-launcher img { width: 34px; height: 34px; border-radius: 9px; }
        #fzn-pokedex-panel {
          position: fixed; right: 18px; top: 78px; z-index: 2147483646;
          width: min(430px, calc(100vw - 30px)); max-height: min(720px, calc(100vh - 100px));
          display: none; flex-direction: column; overflow: hidden;
          border: 1px solid #33415a; border-radius: 16px;
          background: linear-gradient(165deg,#121720 0%,#0b0e14 70%,#080a0f 100%);
          box-shadow: 0 22px 65px rgba(0,0,0,.72),0 0 28px rgba(91,140,255,.18);
          color: #f5f7fb; font-family: Inter,'Segoe UI',Arial,sans-serif;
        }
        #fzn-pokedex-panel.open { display: flex; }
        .fzn-pdx-head { display:flex;align-items:center;gap:10px;padding:12px 13px;border-bottom:1px solid #273247;background:#0f141d;cursor:move;user-select:none; }
        .fzn-pdx-head img { width:34px;height:34px;border-radius:9px;box-shadow:0 0 16px rgba(91,140,255,.25); }
        .fzn-pdx-title { flex:1;min-width:0; }
        .fzn-pdx-title strong { display:block;font-size:14px; }
        .fzn-pdx-title small { display:block;margin-top:2px;color:#8794a8;font-size:9px;letter-spacing:.12em; }
        .fzn-pdx-icon-btn { width:32px;height:32px;border:1px solid #2b374b;border-radius:9px;background:#171d27;color:#dce5f3;cursor:pointer; }
        .fzn-pdx-tabs { display:grid;grid-template-columns:repeat(3,1fr);gap:5px;padding:8px;border-bottom:1px solid #273247;background:#0d1219; }
        .fzn-pdx-tab { min-height:34px;border:1px solid transparent;border-radius:8px;background:transparent;color:#8f9db0;font:700 11px Inter,'Segoe UI',sans-serif;cursor:pointer; }
        .fzn-pdx-tab.active { border-color:rgba(91,140,255,.45);background:rgba(91,140,255,.14);color:#fff; }
        .fzn-pdx-tab-count { display:inline-grid;place-items:center;min-width:17px;height:17px;margin-left:3px;padding:0 4px;border-radius:8px;background:#26344a;color:#bcd0ef;font-size:9px; }
        .fzn-pdx-body { overflow:auto;padding:12px; }
        .fzn-pdx-empty { padding:30px 18px;text-align:center;color:#7f8ba0;font-size:12px;line-height:1.6; }
        .fzn-pdx-card { padding:12px;border:1px solid #273247;border-radius:12px;background:#101620;margin-bottom:9px; }
        .fzn-pdx-pokemon { display:flex;align-items:center;gap:11px; }
        .fzn-pdx-sprite { width:72px;height:72px;object-fit:contain;border-radius:12px;background:#0a0e14;border:1px solid #222d3e; }
        .fzn-pdx-name { font-size:17px;font-weight:850; }
        .fzn-pdx-meta { color:#91a0b5;font-size:11px;margin-top:5px; }
        .fzn-pdx-score { margin-top:7px;font-size:12px;color:#cbd7e8; }
        .fzn-pdx-score b { color:#8fb0ff;font-size:18px; }
        .fzn-pdx-grid { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:10px; }
        .fzn-pdx-stat { padding:9px;border:1px solid #263145;border-radius:9px;background:#0b1017; }
        .fzn-pdx-stat span,.fzn-pdx-stat strong { display:block; }
        .fzn-pdx-stat span { color:#78869b;font-size:9px;text-transform:uppercase; }
        .fzn-pdx-stat strong { margin-top:4px;font-size:13px; }
        .fzn-pdx-iv { color:#67d99a!important; }
        .fzn-pdx-actions { display:flex;gap:7px;margin-top:10px; }
        .fzn-pdx-action { flex:1;min-height:36px;border:1px solid #2b374b;border-radius:9px;background:#171d27;color:#e5ebf4;cursor:pointer;font-size:11px;font-weight:700; }
        .fzn-pdx-action.primary { border-color:#5b8cff;background:#5b8cff;color:#fff; }
        .fzn-pdx-compare { display:grid;grid-template-columns:1fr 1fr;gap:8px; }
        .fzn-pdx-note { padding:9px;border:1px solid rgba(245,190,70,.25);border-radius:9px;background:rgba(245,190,70,.07);color:#c9b77c;font-size:10px;line-height:1.5;margin-top:9px; }
        .fzn-pdx-capture-summary { display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px;color:#9eacc0;font-size:10px; }
        .fzn-pdx-capture-summary b { color:#f5f7fb;font-size:12px; }
        .fzn-pdx-capture-help { display:grid;gap:4px;margin-bottom:10px;padding:10px 11px;border:1px solid rgba(244,190,68,.45);border-radius:9px;background:rgba(244,190,68,.09);color:#d8c58d;font-size:10px;line-height:1.45; }
        .fzn-pdx-capture-help strong { color:#ffe39a;font-size:11px; }
        .fzn-pdx-capture-filters { display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:7px; }
        .fzn-pdx-filter { min-height:32px;border:1px solid #29364a;border-radius:8px;background:#121a25;color:#92a1b6;font:700 10px Inter,'Segoe UI',sans-serif;cursor:pointer; }
        .fzn-pdx-filter.active { border-color:#d4a73c;background:rgba(212,167,60,.14);color:#fff1bc; }
        .fzn-pdx-capture-controls { display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:9px; }
        .fzn-pdx-select,.fzn-pdx-search { min-width:0;height:34px;border:1px solid #29364a;border-radius:8px;background:#0c121a;color:#dbe5f2;padding:0 9px;font:10px Inter,'Segoe UI',sans-serif; }
        .fzn-pdx-capture-list { display:flex;flex-direction:column;gap:5px; }
        .fzn-pdx-capture-row { display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:8px;padding:8px;border:1px solid #29364a;border-radius:8px;background:#0d141d; }
        .fzn-pdx-capture-row.shiny { border-color:rgba(235,190,69,.7);box-shadow:inset 3px 0 #e2b844; }
        .fzn-pdx-capture-sprite { width:34px;height:34px;object-fit:contain; }
        .fzn-pdx-capture-placeholder { display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:#172132;color:#91a2b9;font-size:16px; }
        .fzn-pdx-capture-main { min-width:0; }
        .fzn-pdx-capture-name { overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:800; }
        .fzn-pdx-capture-meta { overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:3px;color:#8392a8;font-size:9px; }
        .fzn-pdx-quality { font-weight:800; }
        .fzn-pdx-quality.fraco { color:#8e9bad; }.fzn-pdx-quality.comum { color:#55dc83; }
        .fzn-pdx-quality.incomum { color:#5cc9f5; }.fzn-pdx-quality.rara { color:#d47cf3; }
        .fzn-pdx-quality.epica { color:#ff9d5c; }.fzn-pdx-quality.lendaria { color:#ffd45d; }
        .fzn-pdx-quality.mitica { color:#ff6f91; }.fzn-pdx-quality.antiga { color:#b99cff; }
        .fzn-pdx-quality.divina { color:#fff3b0;text-shadow:0 0 8px #f4cb5b; }
        .fzn-pdx-capture-time { color:#748297;font-size:9px;white-space:nowrap; }
        .fzn-pdx-capture-footer { display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px;margin-top:9px;padding-top:9px;border-top:1px solid #2a3546;color:#7f8da1;font-size:9px; }
        .fzn-pdx-sync { min-height:30px;border:1px solid #35538a;border-radius:8px;background:#17294a;color:#c7d9ff;padding:0 10px;font:700 9px Inter,'Segoe UI',sans-serif;cursor:pointer; }
        .fzn-pdx-sync:disabled { opacity:.6;cursor:wait; }
        .fzn-pdx-danger { min-height:30px;border:1px solid #6b3035;border-radius:8px;background:#35171b;color:#ffadb5;padding:0 10px;font:700 9px Inter,'Segoe UI',sans-serif;cursor:pointer; }
        .fzn-pdx-toast { position:fixed;right:20px;top:140px;z-index:2147483647;padding:9px 12px;border:1px solid #33415a;border-radius:9px;background:#171d27;color:#eef2f7;font:11px Inter,'Segoe UI',sans-serif;opacity:0;transform:translateY(5px);transition:.15s;pointer-events:none; }
        .fzn-pdx-toast.show { opacity:1;transform:none; }
      `;
      document.documentElement.appendChild(style);

      const launcher = document.createElement('button');
      launcher.id = 'fzn-pokedex-launcher';
      launcher.title = 'Abrir Análise Pokémon';
      launcher.innerHTML = LOGO ? `<img src="${LOGO}" alt="fzN">` : 'fzN';

      const panel = document.createElement('section');
      panel.id = 'fzn-pokedex-panel';
      panel.innerHTML = `
        <header class="fzn-pdx-head">
          ${LOGO ? `<img src="${LOGO}" alt="fzN Idle Hub">` : ''}
          <div class="fzn-pdx-title"><strong>Análise Pokémon</strong><small>LEITOR & ANALISADOR DE IV</small></div>
          <button class="fzn-pdx-icon-btn" data-action="close" title="Fechar">×</button>
        </header>
        <nav class="fzn-pdx-tabs">
          <button class="fzn-pdx-tab active" data-tab="reader">Leitor</button>
          <button class="fzn-pdx-tab" data-tab="compare">Comparar</button>
          <button class="fzn-pdx-tab" data-tab="captures">Capturas <span class="fzn-pdx-tab-count">0</span></button>
        </nav>
        <main class="fzn-pdx-body"></main>
      `;

      const toast = document.createElement('div');
      toast.className = 'fzn-pdx-toast';
      document.documentElement.append(launcher, panel, toast);

      const body = panel.querySelector('.fzn-pdx-body');
      const showToast = (message) => {
        toast.textContent = message;
        toast.classList.add('show');
        clearTimeout(showToast.timer);
        showToast.timer = setTimeout(() => toast.classList.remove('show'), 1800);
      };

      const loadCaptureLog = () => {
        try {
          const parsed = JSON.parse(localStorage.getItem(CAPTURE_STORAGE_KEY) || '[]');
          return Array.isArray(parsed) ? parsed.slice(0, CAPTURE_LOG_LIMIT) : [];
        } catch {
          return [];
        }
      };

      const saveCaptureLog = () => {
        try {
          localStorage.setItem(
            CAPTURE_STORAGE_KEY,
            JSON.stringify(state.captures.slice(0, CAPTURE_LOG_LIMIT))
          );
        } catch {
          // O log é opcional; falhas de armazenamento nunca afetam o jogo.
        }
      };

      state.captures = loadCaptureLog();

      const parseTooltip = (element) => parsePokemonText(
        element?.innerText?.trim() || element?.textContent?.trim() || ''
      );

      const aliases = {
        'mr mime': 'mr-mime',
        'mime jr': 'mime-jr',
        'nidoran female': 'nidoran-f',
        'nidoran f': 'nidoran-f',
        'nidoran male': 'nidoran-m',
        'nidoran m': 'nidoran-m',
        'farfetchd': 'farfetchd',
        'ho oh': 'ho-oh',
        'porygon z': 'porygon-z',
        'type null': 'type-null',
        'jangmo o': 'jangmo-o',
        'hakamo o': 'hakamo-o',
        'kommo o': 'kommo-o'
      };

      const apiName = (name) => {
        let cleaned = normalize(name)
          .toLowerCase()
          .replace(/^shiny\s+/i, '')
          .replace(/^mega\s+/i, '')
          .replace(/[♀]/g, ' female')
          .replace(/[♂]/g, ' male')
          .replace(/['’.]/g, '')
          .replace(/[^a-z0-9 -]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        return aliases[cleaned] || cleaned.replace(/\s+/g, '-');
      };

      const pokemonDataCache = new Map();
      const pokemonData = async (name) => {
        const key = apiName(name);
        if (pokemonDataCache.has(key)) return pokemonDataCache.get(key);

        const request = fetch(`https://pokeapi.co/api/v2/pokemon/${key}`)
          .then((response) => {
            if (!response.ok) throw new Error('Espécie não encontrada na PokéAPI');
            return response.json();
          })
          .catch((error) => {
            pokemonDataCache.delete(key);
            throw error;
          });

        if (pokemonDataCache.size >= 96) {
          pokemonDataCache.delete(pokemonDataCache.keys().next().value);
        }
        pokemonDataCache.set(key, request);
        return request;
      };

      const analyze = async (parsed) => {
        const pokemon = await pokemonData(parsed.name);
        const bases = Object.fromEntries(pokemon.stats.map((item) => [item.stat.name, item.base_stat]));
        const map = { hp:'hp',attack:'attack',defense:'defense',specialAttack:'special-attack',specialDefense:'special-defense',speed:'speed' };
        const ivs = {};
        let totalFloat = 0;

        for (const [key, pokeKey] of Object.entries(map)) {
          const displayed = Number(parsed.stats[key]);
          const base = Number(bases[pokeKey]);
          if (!Number.isFinite(displayed) || !Number.isFinite(base)) continue;
          const exponent = key === 'hp' || key === 'speed' ? 0.95 : 0.80;
          const factor = (parsed.level / 100) * Math.pow(parsed.quality, exponent);
          const estimate = factor > 0 ? ((displayed / factor) - base) / 2 : 0;
          const clamped = Math.max(0, Math.min(32, estimate));
          ivs[key] = {
            estimate: clamped,
            rounded: Math.max(0, Math.min(32, Math.round(clamped * 10) / 10))
          };
          totalFloat += clamped;
        }

        const totalIv = Math.max(0, Math.min(192, Math.ceil(totalFloat)));
        const potential = (totalIv / 192) * 100;
        return { ...parsed, ivs, totalIv, potential, sprite: pokemon.sprites?.front_default || '', analyzedAt: Date.now() };
      };

      const statName = (key) => ({hp:'HP',attack:'ATK',defense:'DEF',specialAttack:'SP.ATK',specialDefense:'SP.DEF',speed:'VEL'})[key] || key;
      const renderPokemon = (item, compact = false) => {
        if (!item) return `<div class="fzn-pdx-empty">Passe o mouse ou clique em um Pokémon no inventário/mercado.<br>O leitor procura nome, nível, qualidade e atributos.</div>`;
        const stats = Object.entries(item.ivs || {})
          .map(([key, value]) => `
            <div class="fzn-pdx-stat">
              <span>${statName(key)}</span>
              <strong>
                ${escapeHtml(item.stats[key])}
                <em class="fzn-pdx-iv">IV ${Number(value.rounded).toFixed(1)}</em>
              </strong>
            </div>
          `)
          .join('');

        const official = Number.isFinite(item.officialIv)
          ? ` • Jogo: ${item.officialIv}/${item.officialIvMax || 192}`
          : '';

        return `
          <div class="fzn-pdx-card">
            <div class="fzn-pdx-pokemon">
              ${item.sprite ? `<img class="fzn-pdx-sprite" src="${escapeHtml(item.sprite)}">` : ''}
              <div>
                <div class="fzn-pdx-name">${escapeHtml(item.name)}</div>
                <div class="fzn-pdx-meta">
                  Nível ${item.level} • Quality ×${item.quality}
                </div>
                <div class="fzn-pdx-score">
                  Potencial <b>${item.potential.toFixed(1)}%</b>
                  • IV estimado ${item.totalIv}/192${official}
                </div>
              </div>
            </div>
            ${compact ? '' : `
              <div class="fzn-pdx-grid">${stats}</div>
              <div class="fzn-pdx-actions">
                <button class="fzn-pdx-action primary" data-action="compare-current">
                  Fixar para comparar
                </button>
                <button class="fzn-pdx-action" data-action="clear-current">
                  Limpar
                </button>
              </div>
              <div class="fzn-pdx-note">
                Estimativa baseada na fórmula do Poké Idle World.
                Em níveis abaixo de 15, o arredondamento dos atributos pode ampliar
                a margem de erro.
              </div>
            `}
          </div>
        `;
      };

      const formatCaptureTime = (timestamp) => {
        const date = new Date(timestamp);
        if (Number.isNaN(date.getTime())) return '';
        return new Intl.DateTimeFormat('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }).format(date).replace(' ', ', ');
      };

      const filteredCaptures = () => {
        const search = normalize(state.captureFilter.search).toLowerCase();
        return state.captures.filter((capture) => {
          if (state.captureFilter.variant === 'shiny' && !capture.shiny) return false;
          if (state.captureFilter.variant === 'normal' && capture.shiny) return false;
          if (
            state.captureFilter.quality !== 'all' &&
            capture.qualityLabel !== state.captureFilter.quality
          ) return false;
          return !search || normalize(capture.name).toLowerCase().includes(search);
        });
      };

      const updateCaptureBadge = () => {
        const badge = panel.querySelector('.fzn-pdx-tab-count');
        if (badge) badge.textContent = String(Math.min(state.captures.length, 999));
      };

      const renderCaptureLog = () => {
        const captures = filteredCaptures();
        const shinyCount = state.captures.filter((capture) => capture.shiny).length;
        const options = QUALITY_LABELS.map((label) => `
          <option value="${escapeHtml(label)}" ${state.captureFilter.quality === label ? 'selected' : ''}>
            ${escapeHtml(label)}
          </option>
        `).join('');
        const rows = captures.map((capture) => {
          const quality = capture.qualityLabel || 'Sem qualidade';
          const iv = Number.isFinite(capture.iv)
            ? `IV ${capture.iv}/${capture.ivMax || 192}`
            : 'IV não informado';
          const level = Number.isFinite(capture.level) ? `Nv.${capture.level}` : 'Nível —';
          const sprite = capture.sprite
            ? `<img class="fzn-pdx-capture-sprite" src="${escapeHtml(capture.sprite)}" alt="">`
            : '<span class="fzn-pdx-capture-placeholder">◉</span>';

          return `
            <article class="fzn-pdx-capture-row ${capture.shiny ? 'shiny' : ''}">
              ${sprite}
              <div class="fzn-pdx-capture-main">
                <div class="fzn-pdx-capture-name">${capture.shiny ? '✨ ' : ''}${escapeHtml(capture.name)}</div>
                <div class="fzn-pdx-capture-meta">
                  ${level} • <span class="fzn-pdx-quality ${slugify(quality)}">${escapeHtml(quality)}</span>
                  • ${iv}${capture.ball ? ` • ${escapeHtml(capture.ball)}` : ''}
                </div>
              </div>
              <time class="fzn-pdx-capture-time">${escapeHtml(formatCaptureTime(capture.capturedAt))}</time>
            </article>
          `;
        }).join('');

        return `
          <div class="fzn-pdx-capture-help">
            <strong>⚠ Como sincronizar as capturas</strong>
            <span>Abra o <b>Log de Capturas</b> do jogo por alguns segundos. Depois da importação, ele pode ser fechado: o histórico continuará salvo nesta conta.</span>
          </div>
          <div class="fzn-pdx-capture-summary">
            <b>Total: ${state.captures.length}</b>
            <span>✨ Shiny: <b>${shinyCount}</b></span>
            <span>Normais: <b>${state.captures.length - shinyCount}</b></span>
          </div>
          <div class="fzn-pdx-capture-filters">
            <button class="fzn-pdx-filter ${state.captureFilter.variant === 'all' ? 'active' : ''}" data-capture-variant="all">Todos</button>
            <button class="fzn-pdx-filter ${state.captureFilter.variant === 'shiny' ? 'active' : ''}" data-capture-variant="shiny">✨ Shiny</button>
            <button class="fzn-pdx-filter ${state.captureFilter.variant === 'normal' ? 'active' : ''}" data-capture-variant="normal">Normais</button>
          </div>
          <div class="fzn-pdx-capture-controls">
            <select class="fzn-pdx-select" data-capture-quality aria-label="Filtrar por qualidade">
              <option value="all">Todas as qualidades</option>
              ${options}
            </select>
            <input class="fzn-pdx-search" data-capture-search type="search" placeholder="Buscar Pokémon" value="${escapeHtml(state.captureFilter.search)}">
          </div>
          <div class="fzn-pdx-capture-list">
            ${rows || '<div class="fzn-pdx-empty">Nenhuma captura encontrada para este filtro.</div>'}
          </div>
          <div class="fzn-pdx-capture-footer">
            <span>${escapeHtml(state.captureSyncMessage)}</span>
            <button class="fzn-pdx-sync" data-action="sync-captures" ${state.captureSyncing ? 'disabled' : ''}>
              ${state.captureSyncing ? 'Sincronizando…' : 'Sincronizar'}
            </button>
            <button class="fzn-pdx-danger" data-action="clear-captures">Limpar histórico</button>
          </div>
        `;
      };

      const render = () => {
        panel.querySelectorAll('.fzn-pdx-tab').forEach((button) => {
          button.classList.toggle('active', button.dataset.tab === state.tab);
        });

        if (state.tab === 'compare') {
          body.innerHTML = `
            <div class="fzn-pdx-compare">
              <div>${renderPokemon(state.comparison, true)}</div>
              <div>${renderPokemon(state.current, true)}</div>
            </div>
            ${
              state.comparison && state.current
                ? `<div class="fzn-pdx-card">
                    <b>Diferença de potencial:</b>
                    ${(state.current.potential - state.comparison.potential).toFixed(1)} pontos
                    <br>
                    <b>Diferença de IV total:</b>
                    ${state.current.totalIv - state.comparison.totalIv}
                  </div>`
                : ''
            }
          `;
          return;
        }

        if (state.tab === 'captures') {
          body.innerHTML = renderCaptureLog();
          return;
        }

        body.innerHTML = renderPokemon(state.current);
      };

      const setOpen = (open) => {
        state.open = Boolean(open);
        panel.classList.toggle('open', state.open);
        if (state.open) {
          installCaptureObservers();
          render();
          if (state.tab === 'captures') syncCaptureLog();
        }
      };
      launcher.addEventListener('click', () => setOpen(!state.open));
      panel.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-tab]');
        if (tab) {
          state.tab = tab.dataset.tab;
          render();
          if (state.tab === 'captures') syncCaptureLog();
          return;
        }
        const variant = event.target.closest('[data-capture-variant]')?.dataset.captureVariant;
        if (variant) {
          state.captureFilter.variant = variant;
          render();
          return;
        }
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (action === 'close') setOpen(false);
        if (action === 'compare-current' && state.current) { state.comparison = state.current; state.tab='compare'; render(); }
        if (action === 'clear-current') { state.current=null; render(); }
        if (action === 'sync-captures') syncCaptureLog(true);
        if (action === 'clear-captures' && window.confirm('Limpar todo o log de capturas desta conta?')) {
          state.captures = [];
          saveCaptureLog();
          updateCaptureBadge();
          render();
          showToast('Histórico de capturas limpo');
        }
      });

      panel.addEventListener('change', (event) => {
        if (!event.target.matches('[data-capture-quality]')) return;
        state.captureFilter.quality = event.target.value;
        render();
      });

      panel.addEventListener('input', (event) => {
        if (!event.target.matches('[data-capture-search]')) return;
        state.captureFilter.search = event.target.value;
        const cursor = event.target.selectionStart;
        render();
        const search = panel.querySelector('[data-capture-search]');
        search?.focus({ preventScroll: true });
        search?.setSelectionRange(cursor, cursor);
      });

      let lastTooltipText = '';
      let analysisTimer = null;

      const processTooltip = (tooltip) => {
        const text = tooltip?.innerText?.trim() || '';
        if (!text || text === lastTooltipText) return;

        const parsed = parseTooltip(tooltip);
        if (!parsed) return;

        lastTooltipText = text;
        clearTimeout(analysisTimer);

        analysisTimer = setTimeout(async () => {
          try {
            const result = await analyze(parsed);
            state.current = result;
            setOpen(true);
            state.tab = 'reader';
            render();
            showToast(`${result.name}: IV ${result.totalIv}/192`);
          } catch (error) {
            showToast(error?.message || 'Não foi possível analisar o Pokémon');
          }
        }, 80);
      };

      let tooltipProbeTimer = 0;
      let tooltipRetryTimer = 0;
      const tooltipSelectors = [
        '.inv-tip',
        '[role="tooltip"]',
        '[data-pokemon-tooltip]',
        '.market-tooltip',
        '.pokemon-tooltip'
      ].join(',');

      const isVisibleElement = (element) => {
        if (!element?.isConnected) return false;
        const rect = element.getBoundingClientRect?.();
        if (!rect || rect.width < 2 || rect.height < 2) return false;
        const style = getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0';
      };

      const findActiveTooltip = () => {
        const candidates = [...document.querySelectorAll(tooltipSelectors)]
          .filter(isVisibleElement)
          .filter((element) => Boolean(parseTooltip(element)));
        return candidates.at(-1) || null;
      };

      const findPokemonCard = (target) => {
        const knownCard = target?.closest?.([
          '[data-pokemon-id]',
          '[data-pokemon]',
          '.pokemon-card',
          '.market-card',
          '.market-item',
          '[class*="market-item"]',
          '[class*="pokemon-card"]'
        ].join(','));
        if (knownCard) {
          const knownText = knownCard.innerText?.trim() || '';
          const knownParsed = parseTooltip(knownCard);
          const knownIvCount = (knownText.match(/\bIV\s*\d+\s*\/\s*\d+/gi) || []).length;
          const knownBuyCount = (knownText.match(/(?:Comprar(?: Agora)?|Buy)/gi) || []).length;
          if (
            knownParsed &&
            (knownParsed.sourceKind !== 'market' || (knownIvCount <= 2 && knownBuyCount <= 1))
          ) return knownCard;
        }

        let current = target instanceof HTMLElement ? target : target?.parentElement;
        for (let depth = 0; current && depth < 10; depth += 1) {
          const text = current.innerText?.trim() || '';
          if (text.length >= 40 && text.length <= 1800) {
            const parsed = parseTooltip(current);
            const ivCount = (text.match(/\bIV\s*\d+\s*\/\s*\d+/gi) || []).length;
            const buyCount = (text.match(/(?:Comprar(?: Agora)?|Buy)/gi) || []).length;
            if (parsed && (parsed.sourceKind !== 'market' || (ivCount <= 2 && buyCount <= 1))) {
              return current;
            }
          }
          current = current.parentElement;
        }
        return null;
      };

      const findMarketDetailsPanel = () => {
        const candidates = new Set(document.querySelectorAll([
          'aside',
          '[data-market-details]',
          '[class*="detail"]',
          '[class*="Detail"]',
          '[id*="detail"]',
          '[id*="Detail"]'
        ].join(',')));

        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let textNode = walker.nextNode();
        let checked = 0;
        while (textNode && checked < 4500) {
          const label = normalize(textNode.nodeValue).toLowerCase();
          if (label.includes('detalhes do anuncio')) {
            let current = textNode.parentElement;
            for (let depth = 0; current && depth < 8; depth += 1) {
              candidates.add(current);
              current = current.parentElement;
            }
            break;
          }
          checked += 1;
          textNode = walker.nextNode();
        }

        return [...candidates]
          .filter((element) => {
            const text = element.innerText?.trim() || '';
            return text.length >= 80 && text.length <= 2600 &&
              /\bIV\s*\d+\s*\/\s*\d+/i.test(text) &&
              /(?:Atributos|Raridade|Rarity)/i.test(text) &&
              Boolean(parseTooltip(element));
          })
          .sort((left, right) => left.innerText.length - right.innerText.length)[0] || null;
      };

      const looksLikeMarketInteraction = (target) => {
        let current = target instanceof HTMLElement ? target : target?.parentElement;
        for (let depth = 0; current && depth < 12; depth += 1) {
          const identity = `${current.id || ''} ${current.className || ''}`;
          if (/(?:market|mercado|listing|auction)/i.test(identity)) return true;
          const text = current.innerText?.trim() || '';
          if (
            text.length >= 20 && text.length <= 6000 &&
            /(?:Comprar|Buy)/i.test(text) && /\bIV\s*\d+\s*\/\s*\d+/i.test(text)
          ) return true;
          current = current.parentElement;
        }
        return false;
      };

      const probeTooltip = (
        delay = 120,
        target = null,
        retry = true,
        includeMarketDetails = false
      ) => {
        clearTimeout(tooltipProbeTimer);
        tooltipProbeTimer = setTimeout(() => {
          tooltipProbeTimer = 0;
          const tooltip = findActiveTooltip() || findPokemonCard(target) ||
            (includeMarketDetails ? findMarketDetailsPanel() : null);
          if (tooltip) {
            clearTimeout(tooltipRetryTimer);
            processTooltip(tooltip);
            return;
          }
          if (retry) {
            clearTimeout(tooltipRetryTimer);
            tooltipRetryTimer = setTimeout(() => {
              tooltipRetryTimer = 0;
              const delayed = findActiveTooltip() || findPokemonCard(target) ||
                (includeMarketDetails ? findMarketDetailsPanel() : null);
              if (delayed) processTooltip(delayed);
            }, 220);
          }
        }, delay);
      };

      document.addEventListener('pointerover', (event) => {
        if (event.target.closest?.('#fzn-pokedex-panel, #fzn-pokedex-launcher')) {
          return;
        }
        probeTooltip(100, event.target);
      }, { capture: true, passive: true });

      document.addEventListener('click', (event) => {
        if (event.target.closest?.('#fzn-pokedex-panel, #fzn-pokedex-launcher')) {
          return;
        }
        let captureLogControl = event.target instanceof HTMLElement ? event.target : null;
        let captureLogRequested = false;
        for (let depth = 0; captureLogControl && depth < 5; depth += 1) {
          const label = captureLogControl.innerText?.trim() || '';
          if (
            label.length > 0 && label.length <= 80 &&
            /(?:log de capturas|capturad[oa]s?)/i.test(normalize(label))
          ) {
            captureLogRequested = true;
            break;
          }
          captureLogControl = captureLogControl.parentElement;
        }
        if (captureLogRequested) scheduleNativeCaptureSync();
        installCaptureObservers();
        const tooltip = event.target.closest?.(tooltipSelectors) ||
          findActiveTooltip() || findPokemonCard(event.target);
        if (tooltip) processTooltip(tooltip);
        else probeTooltip(40, event.target, true, looksLikeMarketInteraction(event.target));
      }, true);

      document.addEventListener('focusin', (event) => {
        if (event.target.closest?.('#fzn-pokedex-panel, #fzn-pokedex-launcher')) {
          return;
        }
        probeTooltip(80, event.target);
      }, true);

      const captureFeedSelectors = [
        '[data-chat-messages]',
        '[data-testid="chat-messages"]',
        '.chat-messages',
        '.chat-message-list',
        '#chat',
        '.chat',
        '.chat-box',
        '.messages-list',
        '.battle-log',
        '.capture-log',
        '[class*="chatMessages"]',
        '[class*="chat-messages"]',
        '[class*="battle-log"]',
        '[class*="capture-log"]',
        '[aria-live="polite"]',
        '[aria-live="assertive"]'
      ].join(',');
      const captureMessageSelectors = [
        '[data-message-id]',
        '[data-testid*="message"]',
        '.chat-message',
        '.message',
        '.notification',
        '.toast',
        '[role="listitem"]',
        'li'
      ].join(',');
      const captureObservers = new WeakMap();
      const nativeCaptureObservers = new WeakMap();
      const processedCaptureNodes = new WeakSet();
      let lastObserverScanAt = 0;
      let nativeCaptureSyncTimer = 0;

      const safeSpriteValue = (value) => {
        const src = String(value || '');
        return /^https?:\/\//i.test(src) && src.length < 1000 ? src : '';
      };
      const safeSpriteUrl = (image) => safeSpriteValue(image?.src);

      const captureSprite = (element) => {
        const preferred = element?.querySelector?.([
          'img[data-pokemon]',
          'img[class*="pokemon"]',
          'img[class*="sprite"]',
          'img[alt*="pokemon" i]'
        ].join(','));
        const preferredSrc = safeSpriteUrl(preferred);
        if (preferredSrc) return preferredSrc;

        const fallback = [...(element?.querySelectorAll?.('img') || [])]
          .find((image) =>
            safeSpriteUrl(image) &&
            !/(?:ball|avatar|icon|emoji)/i.test(
              `${image.className || ''} ${image.alt || ''} ${image.src || ''}`
            )
          );
        return safeSpriteUrl(fallback);
      };

      const captureFieldsKey = (capture) => [
        normalize(capture?.name).toLowerCase(),
        Number.isFinite(Number(capture?.speciesId)) ? Number(capture.speciesId) : '',
        Number.isFinite(Number(capture?.level)) ? Number(capture.level) : '',
        Number.isFinite(Number(capture?.iv)) ? Number(capture.iv) : '',
        Number.isFinite(Number(capture?.quality)) ? Number(capture.quality).toFixed(3) : '',
        normalize(capture?.qualityLabel).toLowerCase(),
        normalize(capture?.ball).toLowerCase(),
        Number.isFinite(Number(capture?.ballId)) ? Number(capture.ballId) : '',
        capture?.shiny ? 'shiny' : 'normal'
      ].join('|');

      const findCaptureMatch = (incoming) => {
        if (incoming.sourceId) {
          const exact = state.captures.findIndex(
            (capture) => capture.sourceId === incoming.sourceId
          );
          if (exact >= 0) return exact;
        }

        const incomingKey = captureSemanticKey(incoming);
        const exactSemantic = state.captures.findIndex((capture) =>
          !capture.sourceId && captureSemanticKey(capture) === incomingKey
        );
        if (exactSemantic >= 0) return exactSemantic;

        const incomingFields = captureFieldsKey(incoming);
        const incomingAt = Number(incoming.capturedAt);
        if (!incoming.sourceId && incoming.sourceText) {
          return state.captures.findIndex((capture) => {
            if (
              capture.sourceId || !capture.sourceText ||
              captureFieldsKey(capture) !== incomingFields
            ) return false;
            const existingAt = Number(capture.capturedAt);
            return Number.isFinite(incomingAt) && Number.isFinite(existingAt) &&
              Math.abs(incomingAt - existingAt) <= 4000;
          });
        }
        if (!incoming.sourceId) return -1;
        return state.captures.findIndex((capture) => {
          if (
            capture.sourceId || !capture.sourceText ||
            captureFieldsKey(capture) !== incomingFields
          ) return false;
          const existingAt = Number(capture.capturedAt);
          return Number.isFinite(incomingAt) && Number.isFinite(existingAt) &&
            Math.abs(incomingAt - existingAt) <= 90_000;
        });
      };

      const mergeCapture = (capture) => {
        if (!capture?.name) return false;
        const incoming = {
          id: capture.id || capture.sourceId ||
            `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...capture,
          sprite: safeSpriteValue(capture.sprite),
          capturedAt: Number(capture.capturedAt) || Date.now()
        };
        const matchIndex = findCaptureMatch(incoming);
        if (matchIndex >= 0) {
          state.captures[matchIndex] = {
            ...state.captures[matchIndex],
            ...incoming,
            id: state.captures[matchIndex].id || incoming.id,
            sprite: incoming.sprite || state.captures[matchIndex].sprite || ''
          };
          return false;
        }
        state.captures.push(incoming);
        return true;
      };

      const finishCaptureMerge = () => {
        const stableIds = new Set();
        const semanticKeys = new Set();
        const recentDom = new Map();
        state.captures = state.captures
          .sort((left, right) => Number(right.capturedAt) - Number(left.capturedAt))
          .filter((capture) => {
            if (capture.sourceId) {
              if (stableIds.has(capture.sourceId)) return false;
              stableIds.add(capture.sourceId);
              return true;
            }
            const semanticKey = captureSemanticKey(capture);
            if (semanticKeys.has(semanticKey)) return false;
            semanticKeys.add(semanticKey);
            if (!capture.sourceText) return true;
            const fieldsKey = captureFieldsKey(capture);
            const capturedAt = Number(capture.capturedAt);
            const previousAt = recentDom.get(fieldsKey);
            if (
              Number.isFinite(capturedAt) && Number.isFinite(previousAt) &&
              Math.abs(previousAt - capturedAt) <= 4000
            ) return false;
            recentDom.set(fieldsKey, capturedAt);
            return true;
          })
          .slice(0, CAPTURE_LOG_LIMIT);
        saveCaptureLog();
        updateCaptureBadge();
        if (state.open && state.tab === 'captures') render();
      };

      const stableTextHash = (value) => {
        let hash = 2166136261;
        const text = String(value || '');
        for (let index = 0; index < text.length; index += 1) {
          hash ^= text.charCodeAt(index);
          hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0).toString(36);
      };

      const findNativeCaptureLogRoot = () => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        let checked = 0;
        while (node && checked < 6000) {
          const label = normalize(node.nodeValue).toLowerCase();
          if (label.includes('log de capturas')) {
            let current = node.parentElement;
            for (let depth = 0; current && depth < 10; depth += 1) {
              const text = current.innerText?.trim() || '';
              if (
                text.length >= 40 && text.length <= 30_000 &&
                /\bTotal\s*:\s*\d+/i.test(text) &&
                (/\bIV\s*\d+\s*\/\s*\d+/i.test(text) || /Nenhuma captura/i.test(text))
              ) return current;
              current = current.parentElement;
            }
          }
          checked += 1;
          node = walker.nextNode();
        }
        return null;
      };

      const findNativeCaptureRows = (root) => {
        if (!(root instanceof HTMLElement)) return [];
        const rows = new Set();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        let checked = 0;
        while (node && checked < 5000) {
          if (/(?:\bIV\b|\d+\s*\/\s*\d+)/i.test(node.nodeValue || '')) {
            let current = node.parentElement;
            let best = null;
            for (let depth = 0; current && root.contains(current) && depth < 9; depth += 1) {
              const text = current.innerText?.trim() || '';
              const ivCount = (text.match(/\bIV\s*\d+\s*\/\s*\d+/gi) || []).length;
              if (
                text.length >= 20 && text.length <= 400 && ivCount === 1 &&
                parseCaptureLogRowText(text)
              ) {
                best = current;
              } else if (best && (text.length > 400 || ivCount > 1)) {
                break;
              }
              current = current.parentElement;
            }
            if (best) rows.add(best);
          }
          checked += 1;
          node = walker.nextNode();
        }
        return [...rows];
      };

      const observeNativeCaptureLog = (root) => {
        if (!(root instanceof HTMLElement) || nativeCaptureObservers.has(root)) return;
        const observer = new MutationObserver(() => {
          clearTimeout(nativeCaptureSyncTimer);
          nativeCaptureSyncTimer = setTimeout(() => {
            nativeCaptureSyncTimer = 0;
            syncNativeCaptureLog();
          }, 120);
        });
        observer.observe(root, { childList: true, subtree: true });
        nativeCaptureObservers.set(root, observer);
      };

      const syncNativeCaptureLog = () => {
        const root = findNativeCaptureLogRoot();
        if (!root) return { found: false, rows: 0, imported: 0 };

        observeNativeCaptureLog(root);
        const rowElements = findNativeCaptureRows(root);
        const occurrences = new Map();
        let imported = 0;
        for (const element of rowElements) {
          const parsed = parseCaptureLogRowText(
            element.innerText?.trim() || element.textContent?.trim() || ''
          );
          if (!parsed) continue;
          const normalizedText = normalize(parsed.sourceText).toLowerCase();
          // Só o próprio sprite é checado aqui (não o container da linha):
          // o container costuma ganhar classes utilitárias transitórias
          // (destaque de "novo item", animações de entrada da lista, etc.)
          // que nada têm a ver com o Pokémon ser shiny, e essas classes
          // tendiam a aparecer justamente na primeira captura depois de um
          // reset do histórico, marcando-a como shiny por engano.
          const spriteElement = element.querySelector('img');
          parsed.shiny = parsed.shiny || /(?:shiny|sparkle)/i.test(
            `${spriteElement?.className || ''} ${spriteElement?.alt || ''}`
          );
          const identityText = `${normalizedText}|${parsed.shiny ? 'shiny' : 'normal'}`;
          const occurrence = occurrences.get(identityText) || 0;
          occurrences.set(identityText, occurrence + 1);
          const explicitId = element.getAttribute('data-capture-id') ||
            element.getAttribute('data-log-id') ||
            element.getAttribute('data-row-key') || '';
          parsed.sourceId = explicitId
            ? `native-log:${explicitId}`
            : `native-log:${stableTextHash(identityText)}:${occurrence}`;
          parsed.sprite = captureSprite(element);
          if (mergeCapture(parsed)) imported += 1;
        }

        state.captureLastSyncAt = Date.now();
        state.captureSyncMessage = rowElements.length
          ? `${rowElements.length} captura(s) lida(s) do log do jogo; ${imported} nova(s).`
          : 'O Log de Capturas está aberto, mas não possui registros neste filtro.';
        finishCaptureMerge();
        return { found: true, rows: rowElements.length, imported };
      };

      const scheduleNativeCaptureSync = () => {
        clearTimeout(nativeCaptureSyncTimer);
        nativeCaptureSyncTimer = setTimeout(() => {
          nativeCaptureSyncTimer = 0;
          const result = syncNativeCaptureLog();
          if (!result.found) {
            nativeCaptureSyncTimer = setTimeout(() => {
              nativeCaptureSyncTimer = 0;
              syncNativeCaptureLog();
            }, 500);
          }
        }, 180);
      };

      const syncCaptureLog = (force = false) => {
        if (state.captureSyncing) return;
        const now = Date.now();
        if (!force && now - state.captureLastSyncAt < 1500) return;

        state.captureSyncing = true;
        state.captureSyncMessage = 'Lendo o histórico oficial desta conta…';
        if (state.open && state.tab === 'captures') render();

        const nativeResult = syncNativeCaptureLog();
        if (!nativeResult.found) {
          state.captureLastSyncAt = Date.now();
          state.captureSyncMessage = 'Abra o Log de Capturas do jogo e clique em Sincronizar.';
        }
        state.captureSyncing = false;
        if (state.open && state.tab === 'captures') render();
      };

      const addCapture = (capture, element) => {
        const now = Date.now();
        const added = mergeCapture({
          ...capture,
          sprite: captureSprite(element),
          capturedAt: Number(capture.capturedAt) || now
        });
        if (added) finishCaptureMerge();
      };

      const inspectCaptureElement = (element) => {
        if (!(element instanceof HTMLElement) || processedCaptureNodes.has(element)) return;
        processedCaptureNodes.add(element);
        const text = element.innerText?.trim() || element.textContent?.trim() || '';
        if (!text || text.length > 700) return;
        const capture = parseCaptureText(text) || parseCaptureLogRowText(text);
        if (capture) addCapture(capture, element);
      };

      const inspectCaptureNode = (node) => {
        const element = node instanceof HTMLElement ? node : node?.parentElement;
        if (!element) return;

        const candidates = [];
        if (element.matches?.(captureMessageSelectors)) candidates.push(element);
        candidates.push(...element.querySelectorAll?.(captureMessageSelectors) || []);

        if (!candidates.length) candidates.push(element);
        candidates.slice(-40).forEach(inspectCaptureElement);
      };

      const observeCaptureRoot = (root) => {
        if (!(root instanceof HTMLElement) || captureObservers.has(root)) return;

        const observer = new MutationObserver((mutations) => {
          for (const mutation of mutations) {
            mutation.addedNodes.forEach(inspectCaptureNode);
          }
        });
        observer.observe(root, { childList: true, subtree: true });
        captureObservers.set(root, observer);

        [...root.querySelectorAll(captureMessageSelectors)]
          .slice(-40)
          .forEach(inspectCaptureElement);
      };

      const installCaptureObservers = (force = false) => {
        const now = Date.now();
        if (!force && now - lastObserverScanAt < 5000) return;
        lastObserverScanAt = now;
        const candidates = [...document.querySelectorAll(captureFeedSelectors)];
        candidates
          .filter((root) => !candidates.some(
            (other) => other !== root && root.contains(other)
          ))
          .forEach(observeCaptureRoot);
      };


      let drag = null;
      panel.querySelector('.fzn-pdx-head').addEventListener('pointerdown', (event) => {
        if (event.target.closest('button')) return;
        const rect = panel.getBoundingClientRect();
        drag = { dx:event.clientX-rect.left, dy:event.clientY-rect.top };
        panel.setPointerCapture?.(event.pointerId);
      });
      window.addEventListener('pointermove', (event) => {
        if (!drag) return;
        panel.style.left = `${Math.max(4, Math.min(innerWidth-panel.offsetWidth-4,event.clientX-drag.dx))}px`;
        panel.style.top = `${Math.max(4, Math.min(innerHeight-panel.offsetHeight-4,event.clientY-drag.dy))}px`;
        panel.style.right='auto';panel.style.bottom='auto';
      });
      window.addEventListener('pointerup', () => { drag=null; });
      installCaptureObservers(true);
      updateCaptureBadge();
      render();
      return true;
    })();
