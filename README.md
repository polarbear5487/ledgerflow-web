# LedgerFlow Web (Phase 1 PWA)

免傳輸線、免重簽、可在 iPhone Safari「加入主畫面」全螢幕運行的個人記帳與淨資產 PWA。

## 本機啟動
```powershell
npm install
npm run dev
```

## 執行核心引擎單元測試（對應第 24 章驗收清單）
```powershell
npm test
```

## 免費線上部署（擇一）
- **GitHub Pages**：推送到 GitHub `main` 分支，到 Repository Settings > Pages 將 Source 設為 **GitHub Actions**，即自動發布 HTTPS 網址。
- **Vercel**：登入 Vercel 匯入此 GitHub 專案，一鍵部署。
