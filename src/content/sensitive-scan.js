// Hassas veri tarayıcı — yakalama anında sayfaya ENJEKTE EDİLİR (executeScript files),
// sonra globalThis.__ulakScan.scan(mode) çağrılır. Testte node'dan import edilir.
//
// Neden ekran görüntüsünde OCR değil de DOM: metin ve konumu sayfada zaten kesin olarak
// var; OCR yavaş, büyük (MB'larca model) ve yanılır. Yanlış alarmı azaltmak için sayısal
// değerlerin sağlama hanesi doğrulanır (IBAN mod-97, kart Luhn, TC kimlik algoritması).
//
// ponytail: tek metin düğümü içindeki eşleşmeler bulunur; birden çok <span>'e bölünmüş
// bir IBAN ve iframe içi kaçar. Kullanıcı Gizle aracıyla elle kapatır; sık görülürse
// ebeveyn öğenin textContent'i üzerinden eşleştirmeye geçilir.
(() => {
  const MAX_NODES = 50000;
  const MAX_RECTS = 300;
  const PAD = 2; // CSS px — harf uçları dışarıda kalmasın

  function luhn(d) {
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = +d[d.length - 1 - i];
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    return sum % 10 === 0;
  }

  function tcknOk(d) {
    if (d.length !== 11 || d[0] === '0') return false;
    const n = [...d].map(Number);
    const odd = n[0] + n[2] + n[4] + n[6] + n[8];
    const even = n[1] + n[3] + n[5] + n[7];
    if (((odd * 7 - even) % 10 + 10) % 10 !== n[9]) return false;
    return n.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === n[10];
  }

  function ibanOk(s) {
    const r = s.slice(4) + s.slice(0, 4);
    let rem = 0;
    for (const ch of r) {
      const v = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
      for (const c of v) rem = (rem * 10 + +c) % 97;
    }
    return rem === 1;
  }

  // Ülkeye göre IBAN uzunluğu (ISO 13616 kaydı). Listede olmayan ülke eşleşmez.
  const IBAN_LEN = {};
  'AD24AE23AL28AT20AZ28BA20BE16BG22BH22BR29CH21CR22CY28CZ24DE22DK18DO28EE20EG29ES24FI18FO18FR27GB22GE22GI23GL18GR27GT28HR21HU28IE22IL23IQ23IS26IT27JO30KW30KZ20LB28LI21LT20LU20LV21MC27MD24ME22MK19MR27MT31MU30NL18NO15PK24PL28PS29PT25QA29RO24RS22SA24SE24SI19SK24SM27TN24TR26UA29VG24XK20'
    .replace(/([A-Z]{2})(\d{2})/g, (_, cc, n) => { IBAN_LEN[cc] = +n; return ''; });

  // Açgözlü desen ardındakini de yutabilir ("kart 4111… 2026", "TR33… 26 SAAT"): eşleşmenin
  // en uzun GEÇERLİ önekini bul. Boşluk/tire atlanır. ok(önek, grupSınırındaMı).
  // Dikkat: önekleri serbestçe denemek yanlış alarm üretir (16 haneli rastgele sayının
  // bir öneki %10 olasılıkla Luhn'u geçer) → kart yalnız grup sınırında, IBAN yalnız
  // ülkesinin tam uzunluğunda denenir.
  function trimValid(str, ok) {
    let compact = '';
    const ends = [];
    for (let i = 0; i < str.length; i++) {
      if (str[i] === ' ' || str[i] === '-') continue;
      compact += str[i];
      ends.push(i + 1);
    }
    for (let n = compact.length; n > 0; n--) {
      const e = ends[n - 1];
      if (ok(compact.slice(0, n), e === str.length || str[e] === ' ' || str[e] === '-')) return e;
    }
    return 0;
  }

  const RULES = [
    { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
    { kind: 'iban', re: /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}/g,
      ok: (s) => s.length === IBAN_LEN[s.slice(0, 2)] && ibanOk(s) },
    // İlk hane: 2-6 Mastercard/Visa/Amex/Discover…, 9 Troy.
    { kind: 'card', re: /\b\d(?:[ -]?\d){12,18}/g,
      ok: (s, atBoundary) => atBoundary && s.length >= 13 && /^[2-69]/.test(s) && luhn(s) },
    { kind: 'tckn', re: /\b[1-9]\d{10}\b/g, ok: tcknOk },
    { kind: 'phone', re: /(?:\+90[ ]?|\b0[ ]?|\b)5\d{2}[ ]?\d{3}[ ]?\d{2}[ ]?\d{2}\b/g },
  ];

  /** Metindeki hassas parçalar: [{kind, start, end}]. Saf — testli. */
  function find(text) {
    const out = [];
    if (!text || !/[@\d]/.test(text)) return out;
    for (const r of RULES) {
      r.re.lastIndex = 0;
      let m;
      while ((m = r.re.exec(text))) {
        const len = r.ok ? trimValid(m[0], r.ok) : m[0].length;
        if (len) out.push({ kind: r.kind, start: m.index, end: m.index + len });
      }
    }
    return out;
  }

  /**
   * Sayfadaki hassas alanların dikdörtgenleri (CSS px).
   * mode 'visible': görünüm koordinatı · 'full': belge koordinatı (kaydırma eklenir).
   * → { vw, rects: [{x,y,w,h,kind}] }
   */
  function scan(mode) {
    const full = mode === 'full';
    const ox = full ? window.scrollX : 0;
    const oy = full ? window.scrollY : 0;
    const vw = window.innerWidth, vh = window.innerHeight;
    const rects = [];
    const add = (r, kind) => {
      if (rects.length >= MAX_RECTS || r.width < 1 || r.height < 1) return;
      if (!full && (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw)) return;
      rects.push({ x: r.left + ox - PAD, y: r.top + oy - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2, kind });
    };

    const skip = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|TEMPLATE)$/;
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node, n = 0; (node = walker.nextNode()) && n < MAX_NODES; n++) {
      if (node.parentElement && skip.test(node.parentElement.tagName)) continue;
      for (const hit of find(node.nodeValue)) {
        range.setStart(node, hit.start);
        range.setEnd(node, hit.end);
        for (const r of range.getClientRects()) add(r, hit.kind);
      }
    }

    // Form alanlarının DEĞERİ metin düğümü değil → ayrıca bak. Şifre alanı her zaman.
    for (const el of document.querySelectorAll('input, textarea')) {
      if (!el.value) continue;
      const pw = el.type === 'password';
      const hits = pw ? [] : find(el.value);
      if (pw || hits.length) add(el.getBoundingClientRect(), pw ? 'password' : hits[0].kind);
    }
    return { vw, rects };
  }

  globalThis.__ulakScan = { find, scan };
})();
