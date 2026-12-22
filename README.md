# 摺紙飛機

摺一架紙飛機，調整它，然後擲出去。飛行表現由紙的形狀計算出來。

目前進度：階段 1（飛行原型）。完整計劃見 [docs/PLAN.md](docs/PLAN.md)。

```bash
npm install
npm run dev      # 開發
npm test         # 測試
npm run build    # 輸出單一檔案 dist/index.html
```

## 結構

| 資料夾 | 內容 |
|---|---|
| `src/flight` | 飛行核心：空氣動力、剛體運動。`model.ts` 是與摺紙核心的接口 |
| `src/bridge` | 把飛機形狀轉成 `FlightModel`，目前是手寫的飛鏢 |
| `src/app` | Three.js 畫面、操作和介面 |

摺紙核心 `src/fold` 會在階段 2 加入。
