@echo off
rem Tests de firestore.rules en el emulador. JAVA_TOOL_OPTIONS: mismo arreglo que apk.cmd (el JDK falla
rem con "Unable to establish loopback connection" en la carpeta TEMP con nombre corto CARONT~1).
if not exist "%USERPROFILE%\.gradle\uds" mkdir "%USERPROFILE%\.gradle\uds"
set "JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=%USERPROFILE%\.gradle\uds"
call firebase emulators:exec --only firestore --project demo-tabsy "vitest run --config vitest.rules.config.ts"
