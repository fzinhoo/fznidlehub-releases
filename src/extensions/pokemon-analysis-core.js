'use strict';

(function exposePokemonAnalysisCore(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }

  if (root) {
    root.__FZN_POKEMON_ANALYSIS_CORE__ = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const QUALITY_LABELS = Object.freeze([
    'Fraco',
    'Comum',
    'Incomum',
    'Rara',
    'Épica',
    'Lendária',
    'Mítica',
    'Antiga',
    'Divina'
  ]);

  const normalize = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const integerFrom = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const cleaned = String(value)
      .replace(/\s/g, '')
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.-]/g, '');
    if (!/\d/.test(cleaned)) return null;
    const converted = Number(cleaned);
    return Number.isFinite(converted) ? converted : null;
  };

  const decimalFrom = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const cleaned = String(value)
      .replace(',', '.')
      .replace(/[^\d.-]/g, '');
    if (!/\d/.test(cleaned)) return null;
    const converted = Number(cleaned);
    return Number.isFinite(converted) ? converted : null;
  };

  const qualityLabelFromValue = (value) => {
    if (!Number.isFinite(value)) return '';
    if (value < 1) return 'Fraco';
    if (value < 1.1) return 'Comum';
    if (value < 1.3) return 'Incomum';
    if (value < 1.5) return 'Rara';
    if (value < 1.7) return 'Épica';
    if (value < 2) return 'Lendária';
    if (value < 3) return 'Mítica';
    if (value < 4) return 'Antiga';
    return 'Divina';
  };

  const qualityLabelFromText = (value) => {
    const text = normalize(value).toLowerCase();
    const aliases = [
      [/\b(?:fraco|fraca|weak)\b/, 'Fraco'],
      [/\b(?:comum|common)\b/, 'Comum'],
      [/\b(?:incomum|uncommon)\b/, 'Incomum'],
      [/\b(?:raro|rara|rare)\b/, 'Rara'],
      [/\b(?:epico|epica|epic)\b/, 'Épica'],
      [/\b(?:lendario|lendaria|legendary)\b/, 'Lendária'],
      [/\b(?:mitico|mitica|mythic)\b/, 'Mítica'],
      [/\b(?:antigo|antiga|ancient)\b/, 'Antiga'],
      [/\b(?:divino|divina|divine)\b/, 'Divina']
    ];

    return aliases.find(([pattern]) => pattern.test(text))?.[1] || '';
  };

  const firstMatch = (text, patterns) => {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) return match[1].trim();
    }
    return '';
  };

  const parsePokemonText = (value) => {
    const text = String(value || '').trim();
    if (
      !text ||
      !/(?:Nv|Lv|N[ií]vel|Level)\.?\s*[:.]?\s*\d+/i.test(text)
    ) {
      return null;
    }

    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (!lines.length) return null;

    const nameFromLevelLine = lines
      .map((line) => line.match(/^(.{2,80}?)\s+(?:Nv|Lv)\.?\s*\d+/i)?.[1]?.trim())
      .find((line) => line && /[\p{L}\p{N}]/u.test(line));
    const cleanNameLine = lines.find((line) =>
      line.length <= 80 &&
      !/^(?:Pok[eé]mon|Comprar(?: Agora)?|Atributos|Tipos?|Pre[cç]o Unit[aá]rio)$/i.test(line) &&
      !/(?:Poder|Power|Qualidade|Quality|Raridade|Rarity|Nv|Lv|N[ií]vel|Level|IV|HP|Atq|Atk|Def|SpA|SpD|Vel|Spe)\b/i.test(line)
    );
    const metadataStart = text.search(
      /\s+(?:Poder|Power|Qualidade|Quality|Raridade|Rarity|Nv|Lv|N[ií]vel|Level)\b/i
    );
    const name = nameFromLevelLine || cleanNameLine || (
      metadataStart > 0 ? text.slice(0, metadataStart).trim() : lines[0]
    );

    const qualityText = firstMatch(text, [
      /Qualidade\s*[:：]?\s*([^\n|•]+)/i,
      /Quality\s*[:：]?\s*([^\n|•]+)/i,
      /Raridade\s*[:：]?\s*([^\n|•]+)/i,
      /Rarity\s*[:：]?\s*([^\n|•]+)/i
    ]);
    const quality = decimalFrom(
      qualityText.match(/(?:×|x)\s*([\d.,]+)/i)?.[1] ||
      qualityText.match(/([\d.,]+)/)?.[1] ||
      text.match(/(?:×|x)\s*([\d.,]+)/i)?.[1]
    );
    const level = integerFrom(
      text.match(/(?:Nv|Lv|N[ií]vel|Level)\.?\s*[:.]?\s*(\d+)/i)?.[1]
    );

    const readStat = (...labels) => {
      const pattern = new RegExp(
        `(?:^|\\s)(?:${labels.join('|')})\\.?\\s*[:：]?\\s*([\\d.,]+)`,
        'i'
      );
      return integerFrom(text.match(pattern)?.[1]);
    };

    const stats = {
      hp: readStat('HP'),
      attack: readStat('Atq(?!\\.?\\s*Esp)', 'Atk(?!\\.?\\s*Sp)', 'Attack(?!\\s*Special)'),
      defense: readStat('Def(?!\\.?\\s*Esp)', 'Defense(?!\\s*Special)'),
      specialAttack: readStat(
        'Atq\\.?\\s*Esp(?:ecial)?',
        'SpA',
        'Sp\\.?Atk',
        'Special Attack'
      ),
      specialDefense: readStat(
        'Def\\.?\\s*Esp(?:ecial)?',
        'SpD',
        'Sp\\.?Def',
        'Special Defense'
      ),
      speed: readStat('Veloc(?:idade)?', 'Vel', 'Spe', 'Speed')
    };

    if (
      !name ||
      !Number.isFinite(level) ||
      !Number.isFinite(quality) ||
      Object.values(stats).filter(Number.isFinite).length < 6
    ) {
      return null;
    }

    const officialIvMatch = text.match(/IV\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i);

    return {
      name,
      level,
      quality,
      qualityText,
      qualityLabel: qualityLabelFromValue(quality),
      stats,
      sourceText: text,
      sourceKind: /(?:Raridade|Rarity|Mercado Global|Detalhes do An[uú]ncio|Comprar(?: Agora)?|dollars)/i.test(text)
        ? 'market'
        : 'tooltip',
      officialIv: integerFrom(officialIvMatch?.[1]),
      officialIvMax: integerFrom(officialIvMatch?.[2]),
      power: integerFrom(text.match(/(?:Poder|Power)\s*[:：]?\s*([\d.,]+)/i)?.[1])
    };
  };

  const objectValue = (sources, keys) => {
    for (const source of sources) {
      if (!source || typeof source !== 'object') continue;
      for (const key of keys) {
        if (source[key] !== null && source[key] !== undefined && source[key] !== '') {
          return source[key];
        }
      }
    }
    return null;
  };

  const normalizeCaptureRow = (row) => {
    if (!row || typeof row !== 'object') return null;
    const pokemon = row.pokemon || row.creature || row.capturedPokemon || row.capture || null;
    const species = pokemon?.species || row.species || null;
    const sources = [pokemon, species, row];
    const name = String(objectValue(sources, [
      'name',
      'pokemonName',
      'creatureName',
      'speciesName'
    ]) || '').trim();
    const speciesId = integerFrom(objectValue(sources, [
      'speciesId',
      'pokeId',
      'pokedexId',
      'dex',
      'number'
    ]));

    if (!name && !Number.isFinite(speciesId)) return null;

    const ivValue = objectValue(sources, ['ivTotal', 'totalIv', 'iv', 'growthTotal']);
    const ivTextMatch = typeof ivValue === 'string'
      ? ivValue.match(/(\d+)\s*\/\s*(\d+)/)
      : null;
    const iv = integerFrom(
      ivTextMatch?.[1] ?? (ivValue && typeof ivValue === 'object'
        ? ivValue.total ?? ivValue.value ?? ivValue.sum
        : ivValue)
    );
    const qualityField = objectValue(sources, [
      'quality',
      'qualityValue',
      'rarityValue',
      'multiplier'
    ]);
    const quality = decimalFrom(
      qualityField && typeof qualityField === 'object'
        ? qualityField.value ?? qualityField.multiplier ?? qualityField.factor
        : qualityField
    );
    const explicitQualityField = objectValue(sources, [
      'qualityLabel',
      'qualityName',
      'rarityLabel',
      'rarityName',
      'rarity',
      'tier',
      'quality'
    ]);
    const explicitQuality = String(
      explicitQualityField && typeof explicitQualityField === 'object'
        ? explicitQualityField.label ?? explicitQualityField.name ?? explicitQualityField.tier ?? ''
        : explicitQualityField || ''
    );
    const ballValue = objectValue(sources, ['ballName', 'pokeballName', 'ball', 'pokeball']);
    const rawBall = String(
      ballValue && typeof ballValue === 'object'
        ? ballValue.name ?? ballValue.label ?? ''
        : ballValue || ''
    ).trim();
    const ball = /^\d+$/.test(rawBall) ? '' : rawBall;
    const ballId = integerFrom(
      objectValue(sources, ['ballId', 'pokeballId', 'itemId']) ??
      (/^\d+$/.test(rawBall) ? rawBall : null)
    );
    const timestampValue = objectValue(sources, [
      'at',
      'capturedAt',
      'createdAt',
      'timestamp',
      'date'
    ]);
    const parsedTimestamp = Date.parse(timestampValue);
    const numericTimestamp = Number(timestampValue);
    const capturedAt = Number.isFinite(parsedTimestamp)
      ? parsedTimestamp
      : Number.isFinite(numericTimestamp)
        ? numericTimestamp < 1_000_000_000_000
          ? numericTimestamp * 1000
          : numericTimestamp
        : Date.now();
    const idValue = objectValue([row], [
      'captureId',
      'logId',
      'id',
      'uuid'
    ]);
    const shiny = Boolean(objectValue(sources, ['shiny', 'isShiny'])) || quality > 1.8;
    const spriteValue = objectValue(sources, ['sprite', 'spriteUrl', 'image', 'imageUrl', 'icon']);
    const sprite = typeof spriteValue === 'string' && spriteValue
      ? spriteValue
      : Number.isFinite(speciesId)
        ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${speciesId}.png`
        : '';

    return {
      sourceId: idValue === null ? '' : `capture-log:${String(idValue)}`,
      name: name || `Pokémon #${speciesId}`,
      speciesId,
      level: integerFrom(objectValue(sources, ['level', 'lvl'])),
      quality,
      qualityLabel: qualityLabelFromText(explicitQuality) || qualityLabelFromValue(quality),
      iv,
      ivMax: integerFrom(
        objectValue(sources, ['ivMax', 'maxIv', 'growthMax']) ?? ivTextMatch?.[2]
      ) || 192,
      ball,
      ballId,
      shiny,
      sprite,
      capturedAt,
      sourceText: ''
    };
  };

  const captureSemanticKey = (capture) => {
    if (!capture || typeof capture !== 'object') return '';
    const timestamp = Number(capture.capturedAt);
    const capturedAt = Number.isFinite(timestamp) ? Math.trunc(timestamp) : '';
    const quality = Number(capture.quality);
    return [
      normalize(capture.name).toLowerCase(),
      Number.isFinite(Number(capture.speciesId)) ? Number(capture.speciesId) : '',
      Number.isFinite(Number(capture.level)) ? Number(capture.level) : '',
      Number.isFinite(Number(capture.iv)) ? Number(capture.iv) : '',
      Number.isFinite(quality) ? quality.toFixed(3) : '',
      normalize(capture.qualityLabel).toLowerCase(),
      normalize(capture.ball).toLowerCase(),
      Number.isFinite(Number(capture.ballId)) ? Number(capture.ballId) : '',
      capture.shiny ? 'shiny' : 'normal',
      capturedAt
    ].join('|');
  };

  const cleanCapturedName = (value) =>
    String(value || '')
      .replace(/^[\s:：\-–—•|]+|[\s:：\-–—•|]+$/g, '')
      .replace(/^(?:um|uma|o|a|the)\s+/i, '')
      .replace(/^shiny\s+/i, '')
      .replace(/[!.,;:]+$/g, '')
      .trim();

  const parseCaptureLogDate = (value, referenceNow = Date.now()) => {
    const match = String(value || '').match(
      /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*,?\s*(\d{1,2}):(\d{2})\b/
    );
    if (!match) return null;

    const reference = new Date(referenceNow);
    let year = match[3]
      ? Number(match[3]) < 100
        ? 2000 + Number(match[3])
        : Number(match[3])
      : reference.getFullYear();
    let timestamp = new Date(
      year,
      Number(match[2]) - 1,
      Number(match[1]),
      Number(match[4]),
      Number(match[5]),
      0,
      0
    ).getTime();

    if (!match[3] && timestamp > Number(referenceNow) + 86_400_000) {
      year -= 1;
      timestamp = new Date(
        year,
        Number(match[2]) - 1,
        Number(match[1]),
        Number(match[4]),
        Number(match[5]),
        0,
        0
      ).getTime();
    }
    return Number.isFinite(timestamp) ? timestamp : null;
  };

  const parseCaptureLogRowText = (value, referenceNow = Date.now()) => {
    const sourceText = String(value || '').trim();
    const text = sourceText.replace(/\s+/g, ' ').trim();
    if (!text || text.length > 400) return null;

    const nameMatch = text.match(
      /^(.{2,80}?)\s+(?:Nv|Lv|N[ií]vel|Level)\.?\s*[:.]?\s*(\d+)/i
    );
    const ivMatch = text.match(/\bIV\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i);
    const capturedAt = parseCaptureLogDate(text, referenceNow);
    if (!nameMatch || !ivMatch || !Number.isFinite(capturedAt)) return null;

    const name = cleanCapturedName(nameMatch[1]);
    if (!name || name.length > 80) return null;

    const quality = decimalFrom(text.match(/(?:×|x)\s*([\d.,]+)/i)?.[1]);
    const qualityLabel = qualityLabelFromText(text) || qualityLabelFromValue(quality);
    const ball = firstMatch(text, [
      /\b((?:Master|Ultra|Great|Pok[eé]|Fast|Level|Lure|Heavy|Love|Friend|Moon|Sport|Safari|Net|Nest|Repeat|Timer|Dive|Luxury|Premier|Dusk|Heal|Quick|Dream|Beast)\s*Ball)\b/i,
      /\b([\p{L}]+\s*Ball)\b/iu
    ]);

    return {
      name,
      level: integerFrom(nameMatch[2]),
      quality,
      qualityLabel,
      iv: integerFrom(ivMatch[1]),
      ivMax: integerFrom(ivMatch[2]),
      ball,
      shiny: /(?:\bshiny\b|✨|✦|🌟)/i.test(text),
      capturedAt,
      sourceText: text
    };
  };

  const parseCaptureText = (value) => {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    if (!text || !/(?:captur|captured|caught|capture)/i.test(normalize(text))) {
      return null;
    }

    const stop = '(?=\\s+(?:Nv|Lv|N[ií]vel|Level|Qualidade|Quality|IV|usando|using|com|with)\\b|\\s*[!•|,;:.]|$)';
    const afterVerb = new RegExp(
      `(?:capturou|capturad[oa]\\s*[:：-]?|captured|caught|captura(?:\\s+(?:realizada|conclu[ií]da|bem[- ]sucedida))?\\s*[:：])\\s+(?:um|uma|o|a|the)?\\s*([\\p{L}\\p{N}.'’♀♂ -]+?)${stop}`,
      'iu'
    );
    const beforeVerb = new RegExp(
      `([\\p{L}\\p{N}.'’♀♂ -]+?)\\s+(?:foi\\s+capturad[oa]|was\\s+(?:captured|caught))${stop}`,
      'iu'
    );

    let rawName = text.match(afterVerb)?.[1] || text.match(beforeVerb)?.[1] || '';
    rawName = cleanCapturedName(rawName);
    if (!rawName || rawName.length > 80) return null;

    const shiny = /(?:\bshiny\b|✨|✦|🌟)/i.test(text);
    const level = integerFrom(
      text.match(/(?:Nv|Lv|N[ií]vel|Level)\.?\s*[:.]?\s*(\d+)/i)?.[1]
    );
    const ivMatch = text.match(/IV\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/i);
    const qualityValue = decimalFrom(
      text.match(/(?:Qualidade|Quality)\s*[:：]?\s*(?:×|x)?\s*([\d.,]+)/i)?.[1]
    );
    const metadata = text.replace(rawName, '');
    const qualityLabel =
      qualityLabelFromText(metadata) || qualityLabelFromValue(qualityValue);
    const ball = firstMatch(text, [
      /\b((?:Master|Ultra|Great|Pok[eé]|Fast|Level|Lure|Heavy|Love|Friend|Moon|Sport|Safari|Net|Nest|Repeat|Timer|Dive|Luxury|Premier|Dusk|Heal|Quick|Dream|Beast)\s*Ball)\b/i,
      /\b([\p{L}]+\s*Ball)\b/iu
    ]);

    if (
      !Number.isFinite(level) &&
      !Number.isFinite(integerFrom(ivMatch?.[1])) &&
      !Number.isFinite(qualityValue) &&
      !qualityLabel &&
      !ball
    ) {
      return null;
    }

    return {
      name: rawName,
      level,
      quality: qualityValue,
      qualityLabel,
      iv: integerFrom(ivMatch?.[1]),
      ivMax: integerFrom(ivMatch?.[2]),
      ball,
      shiny,
      sourceText: text
    };
  };

  return {
    QUALITY_LABELS,
    normalize,
    integerFrom,
    decimalFrom,
    qualityLabelFromValue,
    qualityLabelFromText,
    parsePokemonText,
    parseCaptureText,
    parseCaptureLogRowText,
    normalizeCaptureRow,
    captureSemanticKey
  };
});
