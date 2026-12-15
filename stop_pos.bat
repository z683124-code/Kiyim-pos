@echo off
setlocal enabledelayedexpansion
title KIYIM POS - Tizimni Xavfsiz To'xtatish
color 0C

:: Loyiha root katalogiga o'tish
cd /d "%~dp0"

echo ===================================================
echo         KIYIM POS - XAVFSIZ TO'XTATISH
echo ===================================================
echo.

if not exist "logs" mkdir "logs"

:: 1. 3000-portdagi PID va Jarayonni aniqlash
set FOUND_PID=
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    set FOUND_PID=%%a
)

if "%FOUND_PID%"=="" (
    echo [INFO] 3000-portda ishlayotgan server topilmadi.
    echo KIYIM POS allaqachon to'xtatilgan.
    echo [%DATE% %TIME%] To'xtatish urinishi: 3000-port bo'sh bo'lgan. >> "logs\shutdown.log"
    timeout /t 3 >nul
    exit /b 0
)

echo [TEKSHIRUV] 3000-portda jarayon aniqlandi: PID %FOUND_PID%

:: 2. Jarayon Node.js ekanini va aynan KIYIM POS loyihasiga tegishli ekanini tekshirish
set IS_VALID_KIYIM_POS=0
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "$conn = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if ($conn) { $p = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $conn.OwningProcess) -ErrorAction SilentlyContinue; if ($p -and $p.Name -match '^node(\.exe)?$' -and ($p.CommandLine -match 'kiyim-pos-prototype' -or $p.CommandLine -match 'next')) { Write-Output 'VALID' } else { Write-Output ('INVALID:' + $p.Name + '|' + $p.CommandLine) } } else { Write-Output 'NO_CONN' }"` ) do (
    if "%%v"=="VALID" (
        set IS_VALID_KIYIM_POS=1
    ) else (
        set CHECK_ERR=%%v
    )
)

if "!IS_VALID_KIYIM_POS!"=="0" (
    echo.
    echo ===================================================
    echo [XAVFSIZLIK TO'SIG'I] 3000-portdagi jarayon KIYIM POS emas!
    echo ===================================================
    echo Tafsilot: !CHECK_ERR!
    echo Xavfsizlik qoidasi: Begona jarayonlar va boshqa Node.js dasturlari to'xtatilmaydi!
    echo [%DATE% %TIME%] Rad etildi: 3000-portdagi PID !FOUND_PID! begona jarayon (!CHECK_ERR!) >> "logs\shutdown.log"
    pause
    exit /b 1
)

:: 3. Muloyim (Graceful) to'xtatish usuli
echo [1/2] KIYIM POS jarayoni (PID: %FOUND_PID%) muloyim to'xtatilmoqda...
taskkill /PID %FOUND_PID% /T >nul 2>&1

:: 4. To'xtaganligini tekshirish (3 soniya kutish)
set STOPPED=0
for /l %%i in (1,1,3) do (
    timeout /t 1 /nobreak >nul
    set STILL_BUSY=0
    for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
        set STILL_BUSY=1
    )
    if "!STILL_BUSY!"=="0" (
        set STOPPED=1
        goto AFTER_STOP_CHECK
    )
)

:AFTER_STOP_CHECK
if "!STOPPED!"=="1" (
    echo [MUVAFFAQIYAT] KIYIM POS serveri muvaffaqiyatli to'xtatildi.
    echo [%DATE% %TIME%] Muvaffaqiyatli muloyim to'xtatildi: PID %FOUND_PID% >> "logs\shutdown.log"
    timeout /t 2 >nul
    exit /b 0
)

:: 5. Agar muloyim to'xtamasa, tasdiq so'rab keyin majburan to'xtatish
echo.
echo [OGOHLANTIRISH] Jarayon 3 soniya ichida muloyim to'xtamadi!
set /p FORCE_CONFIRM="Jarayonni majburan (FORCE) to'xtatishga ruxsat berasizmi? (Y/N): "
if /i "!FORCE_CONFIRM!"=="Y" (
    echo [2/2] Majburan to'xtatilmoqda...
    taskkill /PID %FOUND_PID% /T /F >nul 2>&1
    echo [MUVAFFAQIYAT] KIYIM POS serveri majburan to'xtatildi.
    echo [%DATE% %TIME%] Majburan to'xtatildi: PID %FOUND_PID% >> "logs\shutdown.log"
    timeout /t 2 >nul
    exit /b 0
) else (
    echo [BEKOR QILINDI] Majburiy to'xtatish foydalanuvchi tomonidan bekor qilindi.
    echo [%DATE% %TIME%] Majburiy to'xtatish bekor qilindi: PID %FOUND_PID% >> "logs\shutdown.log"
    pause
    exit /b 1
)
