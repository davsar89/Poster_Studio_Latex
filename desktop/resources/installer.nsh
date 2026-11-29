; Customisations of electron-builder's NSIS installer (package.json › build.nsis.include).
;
; What electron-builder already does on an update (same appId: never change it): it finds the installed version in
; the registry, closes Poster Studio if it is running (every process started from the installation folder, the
; editor's server included), uninstalls the old files silently while keeping the user's data, and installs into the
; same folder. Posters (Documents\Poster Studio) and saved templates (~\.poster-studio) are outside the
; installation folder and are never touched.

!include WordFunc.nsh

; Always per user, without the "Anyone who uses this computer / Only for me" page: no administrator rights, and only
; ever one installation (in HKCU) for an update to find and replace. Applies to the uninstaller too.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Installing an older version over a newer one asks first. A silent install (/S) goes ahead.
!macro customInit
  ReadRegStr $0 HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
  ${if} $0 != ""
    ${VersionCompare} "$0" "${VERSION}" $1
    ${if} $1 == 1
      ${IfNot} ${Cmd} `MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "A newer version of ${PRODUCT_NAME} ($0) is already installed.$\r$\n$\r$\nReplace it with the older version ${VERSION}?" /SD IDYES IDYES`
        Quit
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
