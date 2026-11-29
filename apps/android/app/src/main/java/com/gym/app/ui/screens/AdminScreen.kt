package com.gym.app.ui.screens

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.gym.app.data.ApiClient
import org.json.JSONObject
import java.net.URI

/** Where a link from the admin page should go. Pure, so it is unit-tested. */
enum class AdminLink { STAY, LEAVE_TO_APP, EXTERNAL }

fun classifyAdminLink(baseUrl: String, url: String): AdminLink {
    val base = runCatching { URI(baseUrl) }.getOrNull() ?: return AdminLink.EXTERNAL
    val target = runCatching { URI(url) }.getOrNull() ?: return AdminLink.EXTERNAL
    val sameOrigin = target.scheme.equals(base.scheme, ignoreCase = true) &&
        target.host.equals(base.host, ignoreCase = true) && target.port == base.port
    if (!sameOrigin) return AdminLink.EXTERNAL
    val path = target.path.orEmpty()
    return if (path == "/admin" || path.startsWith("/admin/")) AdminLink.STAY else AdminLink.LEAVE_TO_APP
}

/**
 * The gym's real admin dashboard (same server, same account) for staff. Members never see this
 * screen. Navigation is locked to this server's /admin pages: member-site links return to the native
 * app (which already has every member feature) and other sites open in the browser.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun AdminScreen(api: ApiClient, onLeave: () -> Unit) {
    val base = api.serverBaseUrl
    var loading by remember { mutableStateOf(true) }
    var web by remember { mutableStateOf<WebView?>(null) }

    BackHandler {
        val w = web
        if (w != null && w.canGoBack()) w.goBack() else onLeave()
    }

    Box(Modifier.fillMaxSize()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    var signedIn = false
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                            when (classifyAdminLink(base, request.url.toString())) {
                                AdminLink.STAY -> false
                                AdminLink.LEAVE_TO_APP -> { onLeave(); true }
                                AdminLink.EXTERNAL -> {
                                    runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                                    true
                                }
                            }

                        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) { loading = true }

                        override fun onPageFinished(view: WebView, url: String?) {
                            val token = api.sessionToken
                            // The dashboard reads its session from sessionStorage; hand it the app's
                            // session once (this origin only), then reload so it starts signed in.
                            if (!signedIn && token != null && url != null && classifyAdminLink(base, url) == AdminLink.STAY) {
                                signedIn = true
                                view.evaluateJavascript(
                                    "try{sessionStorage.setItem('gym.admin.session',${JSONObject.quote(token)});location.reload()}catch(e){}",
                                    null,
                                )
                                return
                            }
                            loading = false
                        }
                    }
                    loadUrl("$base/admin/")
                    web = this
                }
            },
            onRelease = { it.destroy() },
        )
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
    }
}
