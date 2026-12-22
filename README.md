# 摺紙飛機

摺一架紙飛機，調整它，然後擲出去。飛行表現由紙的形狀計算出來。

目前進度：階段 3（摺紙操作）。完整計劃見 [docs/PLAN.md](docs/PLAN.md)。

```bash
npm install
npm run dev      # 開發：/ 是試飛，/fold.html 是摺紙
npm test         # 測試
npm run build    # 輸出 dist/index.html 和 dist/fold.html，各自是單一檔案
```

## 結構

| 資料夾 | 內容 |
|---|---|
| `src/flight` | 飛行核心：空氣動力、剛體運動。`model.ts` 是與摺紙核心的接口 |
| `src/bridge` | 把飛機形狀轉成 `FlightModel`，目前是手寫的飛鏢 |
| `src/fold` | 摺紙核心：紙層、摺疊、打開、翻面、復原，以及飛鏢和中村鎖的步驟 |
| `src/app` | Three.js 畫面、操作和介面 |
| `src/folding` | 摺紙頁（`fold.html`）：引導步驟、拖紙角、放大鏡、壓線和 3D 翻摺 |

兩個核心暫時未連接，階段 4 才會用摺好的紙計算飛行數據。
