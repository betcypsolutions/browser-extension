// Metin aracı: yazı, ÇİZİLECEĞİ yerde ve çizileceği görünüşte (yazı tipi, boy, renk) yazılır.
// Kutu yazdıkça büyür; Enter/odak kaybı: işle · Esc: vazgeç.
/**
 * look: { left, top (ekran px, yazının sol üstü), font (CSS font, ekran ölçeğinde), lineHeight, color, bg }
 * initial: düzenlenen metnin şimdiki hâli (boş bırakılırsa onText('') — çağıran siler).
 * onClose: kutu kapanınca (işlense de vazgeçilse de) — çağıran gizlediği şekli geri gösterir.
 */
export function openTextInput(look, onText, initial = '', onClose = () => {}) {
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.className = 'text-edit';
  inp.value = initial;
  inp.placeholder = 'Yaz…';
  inp.setAttribute('aria-label', 'Metin — Enter: ekle, Esc: vazgeç');
  Object.assign(inp.style, { font: look.font, lineHeight: look.lineHeight + 'px', height: look.lineHeight + 'px', color: look.color, background: look.bg || 'transparent' });
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = look.font;
  const fit = () => {
    const w = Math.ceil(measure.measureText(inp.value || inp.placeholder).width) + 6;
    inp.style.width = Math.min(w, innerWidth - 16) + 'px';
    inp.style.left = Math.max(8, Math.min(look.left, innerWidth - w - 8)) + 'px';
  };
  inp.style.top = Math.max(8, Math.min(look.top, innerHeight - look.lineHeight - 8)) + 'px';
  fit();
  inp.addEventListener('input', fit);
  document.body.appendChild(inp);
  let done = false;
  const close = () => { inp.remove(); onClose(); };
  const commit = () => {
    if (done) return; done = true;
    const text = inp.value.trim();
    close();
    if (text !== initial.trim() && (text || initial)) onText(text);
  };
  inp.addEventListener('keydown', (ev) => {
    ev.stopPropagation();   // global Esc/kısayollar input'a karışmasın
    if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); done = true; close(); }
  });
  // ÖNEMLİ: focus + blur dinleyicisini bir tick ertele. Aksi halde input'u
  // oluşturan tıklamanın hemen ardından gelen blur, input'u anında kapatıyordu
  // ("T tıklıyorum, kutu çıkmıyor / işlevi yok"). Erteleme ile kutu açık kalır.
  setTimeout(() => {
    inp.focus();
    inp.select();
    inp.addEventListener('blur', commit);
  }, 60);
}
