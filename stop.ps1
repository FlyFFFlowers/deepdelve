param()

$root = (Split-Path -Parent $MyInvocation.MyCommand.Path).TrimEnd("\\")
$rootLower = $root.ToLowerInvariant()

function Get-ProcessMap {
  $map = @{}
  foreach ($process in Get-CimInstance Win32_Process) {
    $map[[int]$process.ProcessId] = $process
  }
  return $map
}

function Get-AncestorIds {
  param(
    [hashtable]$ProcessMap,
    [int]$StartId
  )

  $ids = New-Object System.Collections.Generic.HashSet[int]
  $currentId = $StartId

  while ($ProcessMap.ContainsKey($currentId)) {
    $process = $ProcessMap[$currentId]
    if (-not $ids.Add($currentId)) {
      break
    }
    $currentId = [int]$process.ParentProcessId
  }

  return $ids
}

function Test-IsSeedProcess {
  param($Process)

  $commandLine = ""
  if ($null -ne $Process.CommandLine) {
    $commandLine = [string]$Process.CommandLine
  }
  if (-not $commandLine) {
    return $false
  }

  $normalized = $commandLine.ToLowerInvariant()

  if ($normalized.Contains($rootLower) -and (
      $normalized.Contains("pnpm --filter @deepdelve/api dev") -or
      $normalized.Contains("pnpm --filter web dev") -or
      $normalized.Contains("tsx watch src/index.ts") -or
      $normalized.Contains("\\apps\\api\\node_modules\\.bin") -or
      $normalized.Contains("\\apps\\web\\node_modules\\.bin") -or
      $normalized.Contains("\\apps\\web\\.next\\dev") -or
      $normalized.Contains("\\node_modules\\concurrently")
    )) {
    return $true
  }

  return $false
}

function Add-RelatedProcessIds {
  param(
    [hashtable]$ProcessMap,
    [System.Collections.Generic.HashSet[int]]$TargetIds,
    [int]$SeedId,
    [System.Collections.Generic.HashSet[int]]$ProtectedIds
  )

  $queue = New-Object System.Collections.Generic.Queue[int]
  $queue.Enqueue($SeedId)

  while ($queue.Count -gt 0) {
    $currentId = $queue.Dequeue()
    if ($ProtectedIds.Contains($currentId) -or -not $ProcessMap.ContainsKey($currentId)) {
      continue
    }

    if ($TargetIds.Add($currentId)) {
      foreach ($process in $ProcessMap.Values) {
        if ([int]$process.ParentProcessId -eq $currentId) {
          $queue.Enqueue([int]$process.ProcessId)
        }
      }
    }
  }

  $currentId = $SeedId
  while ($ProcessMap.ContainsKey($currentId)) {
    $process = $ProcessMap[$currentId]
    $parentId = [int]$process.ParentProcessId
    if ($parentId -le 0 -or $ProtectedIds.Contains($parentId) -or -not $ProcessMap.ContainsKey($parentId)) {
      break
    }

    $TargetIds.Add($parentId) | Out-Null
    $currentId = $parentId
  }
}

function Get-PortOwnerIds {
  param(
    [int[]]$Ports
  )

  $ids = New-Object System.Collections.Generic.HashSet[int]

  foreach ($port in $Ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($connection in $connections) {
      $ids.Add([int]$connection.OwningProcess) | Out-Null
    }
  }

  return $ids
}

$processMap = Get-ProcessMap
$protectedIds = Get-AncestorIds -ProcessMap $processMap -StartId $PID
$targetIds = New-Object System.Collections.Generic.HashSet[int]

foreach ($process in $processMap.Values) {
  if (Test-IsSeedProcess -Process $process) {
    Add-RelatedProcessIds -ProcessMap $processMap -TargetIds $targetIds -SeedId ([int]$process.ProcessId) -ProtectedIds $protectedIds
  }
}

$portOwnerIds = Get-PortOwnerIds -Ports @(3000, 3001, 3002)
foreach ($processId in $portOwnerIds) {
  if (-not $processMap.ContainsKey($processId)) {
    continue
  }

  $process = $processMap[$processId]
  $commandLine = ""
  if ($null -ne $process.CommandLine) {
    $commandLine = [string]$process.CommandLine
  }

  if ($commandLine.ToLowerInvariant().Contains($rootLower)) {
    Add-RelatedProcessIds -ProcessMap $processMap -TargetIds $targetIds -SeedId $processId -ProtectedIds $protectedIds
  }
}

if ($targetIds.Count -eq 0) {
  Write-Host "No DeepDelve dev processes found."
  exit 0
}

$targets = @([int[]]$targetIds | Sort-Object)
Write-Host "Stopping DeepDelve processes: $($targets -join ', ')"

foreach ($processId in $targets) {
  taskkill /PID $processId /T /F *> $null
}

Start-Sleep -Milliseconds 500

$remaining = @()
foreach ($processId in $targets) {
  if (Get-Process -Id $processId -ErrorAction SilentlyContinue) {
    $remaining += $processId
  }
}

if ($remaining.Count -gt 0) {
  Write-Host "Some processes are still running: $($remaining -join ', ')" -ForegroundColor Yellow
  exit 1
}

Write-Host "DeepDelve dev processes stopped."
