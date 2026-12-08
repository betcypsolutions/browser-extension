// ─────────────────────────────────────────────────────────────────────────
// GERİ AL / İLERİ AL — ANLIK GÖRÜNTÜ tabanlı, şekil yığını değil.
//
// Eski hâli `annShapes.pop()` / `annRedo.push()` idi: yığın ŞEKİL tutuyordu,
// İŞLEM değil. Sonucu, şekil EKLEMEK dışındaki hiçbir değişikliğin geri
// alınamamasıydı — bir yazıyı taşıdığında "geri al" onu eski yerine
// döndürmüyor, tamamen SİLİYORDU. Yani düzeltme yapınca kaldığın yerden
// devam edemiyordun.
//
// Anlık görüntüde her değişiklik (ekleme · taşıma · ileride düzenleme) aynı
// biçimde kaydedilir; geri al yalnızca bir adım geri gider. Şekiller birkaç
// düzine küçük nesne olduğu için kopyalamanın maliyeti yok.
// ─────────────────────────────────────────────────────────────────────────
function cloneShapes(list) {
  return list.map((s) => (s.points ? { ...s, points: s.points.map((p) => ({ ...p })) } : { ...s }));
}

/** Şekil listesinin geçmişi. Her kayıt listenin KOPYASI; dışarıdaki liste değişse de geçmiş bozulmaz. */
export function createHistory() {
  let steps = [[]];
  let idx = 0;
  return {
    /** Yeni görsel: geçmiş sıfırlanır. İlk liste boş değilse (otomatik gizleme) ayrı bir adımdır → Ctrl+Z açar. */
    reset(initial) {
      steps = initial.length ? [[], cloneShapes(initial)] : [[]];
      idx = steps.length - 1;
    },
    /** Değişikliği yaz. İleri-al dalı varsa (geri alıp yeni iş yapıldıysa) kesilir. */
    push(list) {
      steps.length = idx + 1;
      steps.push(cloneShapes(list));
      idx = steps.length - 1;
    },
    /** Bir adım geri / ileri: o adımdaki listenin kopyası; gidilecek yer yoksa null. */
    undo() { return idx > 0 ? cloneShapes(steps[--idx]) : null; },
    redo() { return idx < steps.length - 1 ? cloneShapes(steps[++idx]) : null; },
  };
}
