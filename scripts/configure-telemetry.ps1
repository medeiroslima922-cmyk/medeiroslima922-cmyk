param([switch]$IncludePrivateMetrics)
$ErrorActionPreference = 'Stop'
$ownerName = 'medeiroslima922-cmyk'
$profileRepo = "$ownerName/$ownerName"

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw 'Instale o GitHub CLI: winget install --id GitHub.cli -e. Depois abra outro terminal e execute gh auth login.'
}
gh auth status
if ($LASTEXITCODE -ne 0) { throw 'Execute gh auth login antes de continuar.' }
$repositoryJson = gh repo list $ownerName --limit 1000 --json nameWithOwner,isArchived
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível listar os repositórios.' }
$repositories = $repositoryJson | ConvertFrom-Json

function Set-SecretFromPrompt {
    param([string]$SecretName, [string[]]$RepositoryNames, [string]$Prompt)
    $secureValue = Read-Host $Prompt -AsSecureString
    $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureValue)
    try {
        $secretValue = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
        if ([string]::IsNullOrWhiteSpace($secretValue)) { throw 'O token não pode ficar vazio.' }
        foreach ($repositoryName in $RepositoryNames) {
            $secretValue | gh secret set $SecretName --repo $repositoryName
            if ($LASTEXITCODE -ne 0) { throw "Falha ao configurar o segredo em $repositoryName." }
            Write-Host "Segredo configurado em $repositoryName."
        }
    } finally {
        $secretValue = $null
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
        $secureValue.Dispose()
    }
}

$targets = @($repositories | Where-Object { -not $_.isArchived -and $_.nameWithOwner -ne $profileRepo } | ForEach-Object { $_.nameWithOwner })
Set-SecretFromPrompt -SecretName 'TELEMETRY_TOKEN' -RepositoryNames $targets -Prompt 'Cole o token de aviso (a entrada ficará oculta)'

if ($IncludePrivateMetrics) {
    Set-SecretFromPrompt -SecretName 'METRICS_TOKEN' -RepositoryNames @($profileRepo) -Prompt 'Cole o token de leitura dos repositórios privados (entrada oculta)'
}

gh api --method POST "repos/$profileRepo/dispatches" -f event_type=telemetry-refresh
if ($LASTEXITCODE -ne 0) { throw 'Segredos gravados, mas não foi possível disparar a primeira atualização.' }
Write-Host "Configuração concluída. Confira https://github.com/$profileRepo/actions"

