@echo off
rem Compila el APK debug. JAVA_TOOL_OPTIONS evita "Unable to establish loopback connection" del JDK en Windows
rem (los sockets Unix del daemon de Gradle fallan en la carpeta TEMP con nombre corto CARONT~1).
if not exist "%USERPROFILE%\.gradle\uds" mkdir "%USERPROFILE%\.gradle\uds"
set "JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=%USERPROFILE%\.gradle\uds"
call "%~dp0..\android\gradlew.bat" -p "%~dp0..\android" assembleDebug
