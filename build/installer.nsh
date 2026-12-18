; Uninstall: remove the Agent Tower hooks from ~/.claude/settings.json (restores the original file
; when nothing else changed). Skipped on updates, where the old version is uninstalled before the new
; one starts: the new app finds its hooks "stale" and re-points them silently.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --disconnect'
  ${endIf}
!macroend
