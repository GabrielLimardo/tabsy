@echo off
rem Compila el AAB firmado para subir a Google Play (android\app\build\outputs\bundle\release\app-release.aab).
rem Necesita android\keystore.properties (lo crea scripts\crear-keystore.cmd). Mismo arreglo de loopback que apk.cmd.
if not exist "%~dp0..\android\keystore.properties" (
  echo Falta android\keystore.properties: corre primero scripts\crear-keystore.cmd
  exit /b 1
)
if not exist "%USERPROFILE%\.gradle\uds" mkdir "%USERPROFILE%\.gradle\uds"
set "JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=%USERPROFILE%\.gradle\uds"
call "%~dp0..\android\gradlew.bat" -p "%~dp0..\android" bundleRelease
