@echo off
rem Crea la clave de SUBIDA a Google Play (una sola vez). keytool te pide las contrasenas: no se guardan en ningun lado
rem salvo en android\keystore.properties, que tenes que completar a mano y NO va a git.
rem Guarda una copia de android\keystore\tabsy-upload.jks y de las contrasenas fuera de esta PC (si se pierde, Play permite
rem pedir una clave de subida nueva, pero tarda dias).
setlocal
set "DIR=%~dp0..\android\keystore"
if exist "%DIR%\tabsy-upload.jks" (
  echo Ya existe %DIR%\tabsy-upload.jks: no la piso.
  exit /b 1
)
if not exist "%DIR%" mkdir "%DIR%"
keytool -genkeypair -v -keystore "%DIR%\tabsy-upload.jks" -alias upload -keyalg RSA -keysize 4096 -validity 10000
if errorlevel 1 exit /b 1
if not exist "%~dp0..\android\keystore.properties" (
  copy "%~dp0..\android\keystore.properties.example" "%~dp0..\android\keystore.properties" >nul
)
echo.
echo Listo. Ahora abri android\keystore.properties y pone las dos contrasenas que acabas de elegir.
