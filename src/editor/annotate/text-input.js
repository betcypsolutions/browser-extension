// Metin aracı: tıklanan yerde açılan yazı kutusu.
// Kutu: tıklanan yere üst-üste binen input koy; Enter/blur'da işle, Esc iptal.
/** initial: düzenlenen metnin şimdiki hâli (boş bırakılırsa onText('') — çağıran siler). */
export function openTextInput(e, onText, initial = '') {
  const inp = document.createElement('input');
  inp.type = 'text';
  inp.value = initial;
  inp.placeholder = 'Metin yaz, Enter…';
  inp.style.cssText = 'position:fixed;z-index:90;font:600 16px system-ui;padding:4px 8px;border:1px solid #4de3ff;border-radius:8px;background:#10131c;color:#fff;caret-color:#4de3ff;min-width:160px;outline:none;box-shadow:0 4px 16px rgba(0,0,0,.5);';
  // Ekrandan taşmasın
  inp.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - 180)) + 'px';
  inp.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - 44)) + 'px';
  document.body.appendChild(inp);
  let done = false;
  const commit = () => {
    if (done) return; done = true;
    const text = inp.value.trim();
    inp.remove();
    if (text !== initial.trim() && (text || initial)) onText(text);
  };
  inp.addEventListener('keydown', (ev) => {
    ev.stopPropagation();   // global Esc/kısayollar input'a karışmasın
    if (ev.key === 'Enter') { ev.preventDefault(); commit(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); done = true; inp.remove(); }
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
