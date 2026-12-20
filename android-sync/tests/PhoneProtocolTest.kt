package org.prohor.sync

fun main() {
    val main = "https://prohor-main.vercel.app"
    val review = "https://prohor-connected-health-review.vercel.app"
    val code = "A".repeat(43)
    check(parseLinkInput(" ${code} ", main) == LinkInput.Ticket(code, false))
    check(parseLinkInput("$main/#prohor-link=$code", main) == LinkInput.Ticket(code, true))
    check(parseLinkInput("$review/#prohor-link=$code", main) == LinkInput.WrongServer)
    check(parseLinkInput("$main:8443/#prohor-link=$code", main) == LinkInput.WrongServer)
    check(parseLinkInput("$main:443/#prohor-link=$code", main) == LinkInput.Ticket(code, true))
    check(parseLinkInput("$main/?code=$code#prohor-link=$code", main) == LinkInput.Invalid)
    check(parseLinkInput("${main.replace("https", "http")}/#prohor-link=$code", main) == LinkInput.Invalid)
    check(parseLinkInput("https://unexpected@prohor-main.vercel.app/#prohor-link=$code", main) == LinkInput.Invalid)
    check(parseLinkInput("$main/#prohor-link=short", main) == LinkInput.Invalid)
    check(linkResult(200, true) == LinkResult.LINKED)
    check(linkResult(401, true) == LinkResult.EXPIRED_OR_USED)
    check(linkResult(401, false) == LinkResult.UNRECOGNIZED)
    check(linkResult(403, true) == LinkResult.UNAUTHORIZED)
    check(linkResult(503, true) == LinkResult.RETRY)
    check(linkResult(302, true) == LinkResult.UNAVAILABLE)
    check(failedUpload(401) == SyncResult.LINK)
    check(failedUpload(403) == SyncResult.REJECTED)
    check(failedUpload(429) == SyncResult.RETRY)
    println("PASS 18 phone link and upload protocol checks")
}
