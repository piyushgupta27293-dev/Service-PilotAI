@echo off
cd /d "%~dp0"

if not exist "target\servicepilot-1.0.0.jar" (
  echo ServicePilot backend build was not found.
  echo Build it first with: mvn package -DskipTests
  pause
  exit /b 1
)

if not defined SERVICEPILOT_ADMIN_EMAIL (
  echo Admin sign-in is disabled until secure admin environment variables are configured.
)

echo Starting ServicePilot API at http://localhost:8080
echo Keep this window open while using bookings, signup or login.
java -jar "target\servicepilot-1.0.0.jar"
pause
