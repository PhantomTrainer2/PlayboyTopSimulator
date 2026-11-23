# Limita TODO o uso de CPU dos testes (servidores de teste e Edge dos testes) a um teto do computador.
# Uso: powershell -ExecutionPolicy Bypass -File tools/qa/governor.ps1 [-Pct 25] [-Once]
# Como funciona: cria um Job Object do Windows com teto rígido de CPU (soma de todos os processos dentro dele)
# e coloca lá dentro:
#   - node.exe que escuta numa porta de teste (3300-3999) ou que roda tools/qa/run.mjs;
#   - msedge.exe (e filhos) lançados por esses node (os testes no navegador);
# Tudo com prioridade abaixo do normal. NÃO toca no servidor da sua mesa real (porta 3000), no Brave, Discord, WhatsApp etc.
# Mantém-se rodando e repete a cada 3 s (novos processos entram sozinhos). Para parar: feche a janela/processo.
param([int]$Pct = 25, [switch]$Once)
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class QaJob {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr h, int c, IntPtr p, int len);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] struct CPURATE { public uint ControlFlags; public uint CpuRate; }
  public static IntPtr Make(uint pct) {
    IntPtr h = CreateJobObject(IntPtr.Zero, null);
    CPURATE c; c.ControlFlags = 0x1 | 0x4; c.CpuRate = pct * 100; // ENABLE | HARD_CAP, em centésimos de %
    IntPtr p = Marshal.AllocHGlobal(8); Marshal.StructureToPtr(c, p, false);
    bool ok = SetInformationJobObject(h, 15, p, 8); Marshal.FreeHGlobal(p);
    return ok ? h : IntPtr.Zero;
  }
  public static bool Add(IntPtr job, int pid) {
    IntPtr h = OpenProcess(0x0101, false, pid); if (h == IntPtr.Zero) return false; // SET_QUOTA | TERMINATE
    bool r = AssignProcessToJobObject(job, h); CloseHandle(h); return r;
  }
}
"@
$job = [QaJob]::Make([uint32]$Pct)
if ($job -eq [IntPtr]::Zero) { Write-Host 'Falhou ao criar o limite de CPU'; exit 1 }
Write-Host "Limite de CPU dos testes: $Pct% do computador (job object). Ctrl+C para parar."
$inJob = New-Object 'System.Collections.Generic.HashSet[int]'
function Step {
  $procs = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine
  $byParent = @{}
  foreach ($p in $procs) { if (-not $byParent.ContainsKey([int]$p.ParentProcessId)) { $byParent[[int]$p.ParentProcessId] = @() }; $byParent[[int]$p.ParentProcessId] += $p }
  $testPorts = @{}
  Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge 3300 -and $_.LocalPort -le 3999 } | ForEach-Object { $testPorts[[int]$_.OwningProcess] = $true }
  $roots = @()
  foreach ($p in $procs) {
    if ($p.Name -ne 'node.exe') { continue }
    $cl = [string]$p.CommandLine
    if ($testPorts.ContainsKey([int]$p.ProcessId) -or $cl -match 'run\.mjs' -or $cl -match 'tools[\\/]qa') { $roots += $p }
  }
  $queue = New-Object System.Collections.Queue
  foreach ($r in $roots) { $queue.Enqueue($r) }
  while ($queue.Count -gt 0) {
    $p = $queue.Dequeue(); $id = [int]$p.ProcessId
    if (-not $inJob.Contains($id)) {
      if ([QaJob]::Add($job, $id)) { [void]$inJob.Add($id); try { (Get-Process -Id $id -ErrorAction Stop).PriorityClass = 'BelowNormal' } catch {} }
    }
    if ($byParent.ContainsKey($id)) { foreach ($c in $byParent[$id]) { if ($c.Name -ne 'conhost.exe') { $queue.Enqueue($c) } } }
  }
}
do { try { Step } catch { Write-Host "aviso: $_" }; if (-not $Once) { Start-Sleep 3 } } while (-not $Once)
