@echo off
rem APK release firmado (para descarga directa desde GitHub Releases). Misma firma que el AAB de Play.
rem JAVA_TOOL_OPTIONS: mismo arreglo que apk.cmd.
if not exist "%USERPROFILE%\.gradle\uds" mkdir "%USERPROFILE%\.gradle\uds"
set "JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=%USERPROFILE%\.gradle\uds"
call "%~dp0..\android\gradlew.bat" -p "%~dp0..\android" assembleRelease
