# Imprime en una impresora de Windows mandando bytes "crudos" (ESC/POS),
# sin pasar por el driver gráfico: así sale con la letra de la impresora
# y con corte automático.
#
#   -Printer   nombre de la impresora en Windows
#   -DllPath   dónde se guarda el código compilado (para que la próxima
#              impresión sea más rápida)
# Los bytes llegan por la entrada estándar, en base64.
#
# Con -List en vez de imprimir, devuelve las impresoras instaladas en JSON.

param(
  [string]$Printer = "",
  [string]$DllPath = "",
  [switch]$List
)

$ErrorActionPreference = "Stop"

if ($List) {
  Get-CimInstance Win32_Printer |
    Select-Object @{ n = "name"; e = { $_.Name } }, @{ n = "isDefault"; e = { [bool]$_.Default } } |
    ConvertTo-Json -Compress
  exit 0
}

$source = @"
using System;
using System.Runtime.InteropServices;
public static class DonBlasRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern int StartDocPrinter(IntPtr h, int level, DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int len, out int written);
  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("No se encontró la impresora \"" + printer + "\"");
    try {
      var di = new DOCINFO { pDocName = "Don Blas App", pDataType = "RAW" };
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("La impresora no aceptó el trabajo (error " + Marshal.GetLastWin32Error() + ")");
      StartPagePrinter(h);
      int written;
      bool ok = WritePrinter(h, data, data.Length, out written);
      EndPagePrinter(h);
      EndDocPrinter(h);
      if (!ok || written != data.Length) throw new Exception("No se pudo mandar el ticket a la impresora");
    } finally { ClosePrinter(h); }
  }
}
"@

if (-not ("DonBlasRawPrinter" -as [type])) {
  if ($DllPath -and (Test-Path $DllPath)) {
    Add-Type -Path $DllPath
  } elseif ($DllPath) {
    Add-Type -TypeDefinition $source -OutputAssembly $DllPath
    Add-Type -Path $DllPath
  } else {
    Add-Type -TypeDefinition $source
  }
}

if (-not $Printer) {
  $Printer = (Get-CimInstance Win32_Printer | Where-Object Default | Select-Object -First 1).Name
  if (-not $Printer) { throw "No hay una impresora predeterminada en Windows" }
}

$base64 = [Console]::In.ReadToEnd().Trim()
[DonBlasRawPrinter]::Send($Printer, [Convert]::FromBase64String($base64))
Write-Output "ok"
