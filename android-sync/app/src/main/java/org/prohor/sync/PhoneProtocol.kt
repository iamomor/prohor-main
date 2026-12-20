package org.prohor.sync

import java.net.URI

sealed interface LinkInput {
    data class Ticket(val value: String, val hasServer: Boolean) : LinkInput
    data object WrongServer : LinkInput
    data object Invalid : LinkInput
}

private val ticketPattern = Regex("[A-Za-z0-9_-]{43}")

fun parseLinkInput(input: String, server: String): LinkInput {
    val value = input.trim()
    if (ticketPattern.matches(value)) return LinkInput.Ticket(value, false)
    val link = runCatching { URI(value) }.getOrNull() ?: return LinkInput.Invalid
    val code = link.rawFragment?.removePrefix("prohor-link=")
    if (link.scheme != "https" || link.host == null || link.rawUserInfo != null || link.rawQuery != null ||
        link.rawPath != "/" || link.rawFragment?.startsWith("prohor-link=") != true ||
        code == null || !ticketPattern.matches(code)) return LinkInput.Invalid
    val expected = URI(server)
    if (!link.host.equals(expected.host, ignoreCase = true) ||
        (if (link.port == -1) 443 else link.port) != (if (expected.port == -1) 443 else expected.port)) {
        return LinkInput.WrongServer
    }
    return LinkInput.Ticket(code, true)
}

enum class LinkResult { LINKED, EXPIRED_OR_USED, UNRECOGNIZED, UNAUTHORIZED, RETRY, UNAVAILABLE, REJECTED }

fun linkResult(status: Int, hasServer: Boolean): LinkResult = when (status) {
    200 -> LinkResult.LINKED
    401 -> if (hasServer) LinkResult.EXPIRED_OR_USED else LinkResult.UNRECOGNIZED
    403 -> LinkResult.UNAUTHORIZED
    429, in 500..599 -> LinkResult.RETRY
    404, in 300..399 -> LinkResult.UNAVAILABLE
    else -> LinkResult.REJECTED
}

enum class SyncResult { SAVED, EMPTY, UNCHANGED, LINK, CONSENT, HEALTH_CONNECT_UNAVAILABLE, RETRY, REJECTED, ERROR }

fun failedUpload(status: Int): SyncResult = when (status) {
    401 -> SyncResult.LINK
    429, in 500..599 -> SyncResult.RETRY
    else -> SyncResult.REJECTED
}
