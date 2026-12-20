@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 고친 내용을 깃허브에 올립니다. 올리면 다른 사람들의 빵또스토리가 다음에 켤 때 자동으로 바뀝니다.
set "NOTE="
set /p NOTE=바뀐 점을 한 줄로 적어 주세요: 
if "%NOTE%"=="" set "NOTE=업데이트"
node release.cjs "%NOTE%"
git add -A
git commit -m "%NOTE%"
git push
echo.
echo 끝났습니다.
pause
