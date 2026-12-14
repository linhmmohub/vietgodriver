@echo off
chcp 65001 >nul
REM Chay thu web VietGo Ops tren may (du lieu that tu Firestore)
REM Vao dung thu muc chua file nay
cd /d "%~dp0"

REM Cai thu vien neu chua co thu muc node_modules
if not exist node_modules (
  echo Dang cai thu vien lan dau, vui long doi...
  call npm install
)

REM Mo may chu API (cong 3001) trong cua so rieng
start "VietGo API" cmd /k "node --import tsx scripts/dev-api.ts"

REM Mo giao dien web (cong 5173) trong cua so rieng
REM (goi thang vite bang node vi ten thu muc co dau "&" lam npx bi loi)
start "VietGo Web" cmd /k "node node_modules\vite\bin\vite.js --port 5173"

REM Doi khoang 5 giay cho hai may chu khoi dong
timeout /t 5 /nobreak >nul

REM Mo trinh duyet
start "" http://localhost:5173
