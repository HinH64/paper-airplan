# 摺紙飛機

摺一架紙飛機，調整它，然後擲出去。飛行表現由紙的形狀計算出來。

目前進度：階段 5（三款飛機、體育館和音效）。完整計劃見 [docs/PLAN.md](docs/PLAN.md)。

```bash
npm install
npm run dev      # 開發
npm test         # 測試
npm run build    # 輸出 dist/index.html，單一檔案
```

## 結構

| 資料夾 | 內容 |
|---|---|
| `src/flight` | 飛行核心：空氣動力、剛體運動。`model.ts` 是與摺紙核心的接口 |
| `src/bridge` | 把摺好的紙張開成立體飛機，再計算 `FlightModel`：重心、慣量和翼片 |
| `src/fold` | 摺紙核心：紙層、摺疊、打開、翻面、復原，以及三款飛機的步驟 |
| `src/app` | 遊戲流程（`main.ts`）、試飛畫面（`flying.ts`）、體育館（`world.ts`）和音效（`sound.ts`） |
| `src/folding` | 摺紙畫面：引導步驟、拖紙角、放大鏡和 3D 翻摺 |

兩個核心互不引用，只由 `src/bridge` 連接。
