param([string]$CredentialFile = 'test-results/showcase-role-credentials.private.json')
$ErrorActionPreference='Stop'
$origin='https://prohor-main.vercel.app'
$fixtures=Get-Content -Raw -LiteralPath $CredentialFile|ConvertFrom-Json
$results=@()
function Read-Api($path,$session) {
  Invoke-RestMethod -Uri "$origin$path" -WebSession $session -TimeoutSec 40
}
function Write-Api($path,$payload,$session,$user) {
  Invoke-RestMethod -Uri "$origin$path" -Method Post -WebSession $session -Headers @{
    Origin=$origin;'X-Prohor-Account'=$user;'Idempotency-Key'=[guid]::NewGuid().ToString()
  } -ContentType application/json -Body ($payload|ConvertTo-Json -Depth 16) -TimeoutSec 40
}
foreach($fixture in $fixtures){
  $password=[Net.NetworkCredential]::new('',(ConvertTo-SecureString $fixture.encryptedPassword)).Password
  $null=Invoke-RestMethod -Uri "$origin/auth/sign-in" -Method Post -Headers @{Origin=$origin} -ContentType application/json -Body (
    @{email=$fixture.email;password=$password;next='/account'}|ConvertTo-Json) -SessionVariable web -TimeoutSec 40
  $password=$null
  $account=Read-Api '/auth/account' $web
  $user=$account.account.userId
  foreach($path in @('/account/barta','/account/poth?tab=plan')){
    $page=Invoke-WebRequest -Uri "$origin$path" -WebSession $web -TimeoutSec 40
    if($page.StatusCode -ne 200 -or $page.BaseResponse.RequestMessage.RequestUri.AbsolutePath -eq '/sign-in'){
      throw 'Own account module page was not rendered'
    }
  }
  if($fixture.purpose -in @('doctor','chw','supporter')){
    $drafts=Read-Api '/api/module-drafts' $web
    if($drafts.userId -ne $user -or @($drafts.drafts).Count -ne 4){throw 'Own module drafts missing'}
    $plan=($drafts.drafts|Where-Object module -eq poth).payload
    if(@($plan.places).Count -lt 2 -or @($plan.checklist).Count -ne 8){throw 'Rich visit plan missing'}
    $history=Read-Api '/api/barta/history' $web
    if(-not @($history.turns|Where-Object question -eq 'What is antenatal care?').Count){throw 'Grounded history missing'}
  }
  if($fixture.purpose -in @('doctor','chw')){
    $queue=Read-Api '/api/provider/requests?limit=50' $web
    $allTypes=@($queue.data.items|Where-Object purpose -eq 'SHOWCASE V2 all seven authorized record types')
    if($allTypes.Count -ne 1){throw 'All-types pending fixture missing'}
    $projection=Read-Api "/api/care-requests/$($allTypes[0].id)" $web
    if(@($projection.data.consentedRecords).Count -ne 7){throw 'Seven authorized synthetic projections missing'}
    $own=@($queue.data.items|Where-Object purpose -eq 'SHOWCASE V2 synthetic operator fixture · bondhon')
    if($own.Count -ne 1){throw 'Expected one fixture in own provider queue'}
    $request=$own[0]
    $detail=Read-Api "/api/care-requests/$($request.id)" $web
    if(@($detail.data.consentedRecords).Count -ne 1){throw 'Exact authorized record projection missing'}
    if($request.status -eq 'delivered'){
      $ack=Write-Api "/api/provider/requests/$($request.id)/acknowledge" @{expectedRevision=$request.revision} $web $user
      if($ack.data.status -ne 'acknowledged'){throw 'Acknowledgement not confirmed'}
      $request=$ack.data
    }
    if($request.status -eq 'acknowledged'){
      $reply=Write-Api "/api/provider/requests/$($request.id)/respond" @{
        expectedRevision=$request.revision;message='SHOWCASE V2 · কৃত্রিম ডেমো উত্তর: সাক্ষাতের প্রশ্ন ও কাগজ গুছিয়ে রাখার প্রস্তুতি দেখা হয়েছে। এটি চিকিৎসা পরামর্শ নয়।'
      } $web $user
      if($reply.data.status -ne 'responded'){throw 'Response not confirmed'}
    }
    $shonket=Read-Api '/api/provider/requests?workflow=shonket&limit=50' $web
    $concern=@($shonket.data|Where-Object message -like 'SHOWCASE V2*')
    if($concern.Count -ne 1){throw 'Expected one Shonket fixture'}
    if($concern[0].status -eq 'delivered'){
      $ack=Write-Api "/api/provider/requests/$($concern[0].id)/acknowledge" @{expectedRevision=$concern[0].revision} $web $user
      if($ack.data.status -ne 'acknowledged'){throw 'Shonket acknowledgement not confirmed'}
    }
    $results += @{role=$fixture.purpose;ownDrafts=4;groundedHistory=$true;authorizedRecords=7;bondhon='responded + delivered';shonket='acknowledged';accountPages=2}
  } elseif($fixture.purpose -eq 'supporter'){
    $tasks=Read-Api '/api/support-tasks' $web
    $samples=@($tasks.tasks|Where-Object {$_.note -like 'SHOWCASE V2*' -or ($_.kind -eq 'daily_help' -and -not $_.noteVisible)})
    if($samples.Count -lt 5){throw 'Support tasks missing'}
    $private=@($samples|Where-Object kind -eq daily_help)[0]
    if($private.note){throw 'Private note leaked to supporter'}
    foreach($task in $samples|Where-Object kind -in @('transport','hospital_bag')){
      if($task.status -eq 'assigned'){$null=Write-Api '/api/support-tasks' @{action='acknowledge';taskId=$task.id} $web $user}
      if($task.kind -eq 'transport' -and $task.status -ne 'completed'){
        $null=Write-Api '/api/support-tasks' @{action='complete';taskId=$task.id} $web $user
      }
    }
    $results += @{role='supporter';ownDrafts=4;groundedHistory=$true;taskKinds=5;privateNoteHidden=$true}
  } elseif($fixture.purpose -eq 'mother'){
    $records=Read-Api '/api/jibonrekha' $web
    $pregnancy=@($records.pregnancies|Where-Object label -eq 'Bujhi showcase QA (synthetic)')
    $parent=if($pregnancy.Count){$pregnancy[0].id}else{
      (Write-Api '/api/jibonrekha' @{type='pregnancy';record=@{label='Bujhi showcase QA (synthetic)';estimatedDueDate=$null;lastMenstrualPeriodDate=$null}} $web $user).id
    }
    $hash=(Get-FileHash -LiteralPath 'public/bujhi/synthetic-supported.png' -Algorithm SHA256).Hash.ToLowerInvariant()
    $field='a2600000-0000-4000-8000-000000000011'
    # The printed synthetic image was checked: 11.4 g/dL, 2025-01-14. No OCR claim.
    $review=Write-Api '/api/reports/reviews' @{
      reportId='a2600000-0000-4000-8000-000000000012';pregnancyId=$parent;fieldId=$field;sourceSha256=$hash
      rawLabel='Hemoglobin';rawValue='';rawUnit='g/dL';reviewedValue='11.4';reviewedUnit='g/dL';observedOn='2025-01-14';decision='verified'
    } $web $user
    $payload=@{reviewId=$review.reviewId;fieldId=$field;confirmSave=$true}
    $commit=Write-Api '/api/reports/commit' $payload $web $user
    $retry=Write-Api '/api/reports/commit' $payload $web $user
    if(-not $commit.saved -or $retry.observationId -ne $commit.observationId){throw 'Report commit retry failed'}
    $records=Read-Api '/api/jibonrekha' $web
    if(@($records.observations|Where-Object id -eq $commit.observationId).Count -ne 1){throw 'Reviewed report not restored'}
    $results += @{role='fresh-mother-QA';bujhi='reviewed-and-saved';commitRetrySingleObservation=$true}
  }
}
$results|ConvertTo-Json -Depth 8|Set-Content -LiteralPath 'test-results/showcase-v2-live-results.json' -Encoding utf8
$results|ConvertTo-Json -Depth 8
