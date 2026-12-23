package com.example

import android.annotation.SuppressLint
import android.content.res.AssetManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color as ComposeColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.IOException

private const val LOCAL_ORIGIN = "https://appassets.androidplatform.net"
private const val ENTRY_URL = "$LOCAL_ORIGIN/assets/index.html"

class MainActivity : ComponentActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    hideSystemBars()

    setContent {
      Box(
        modifier = Modifier
          .fillMaxSize()
          .background(ComposeColor(0xFF1C2E3A))
      ) {
        TimberlineWebView(modifier = Modifier.fillMaxSize())
      }
    }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      hideSystemBars()
    }
  }

  private fun hideSystemBars() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    val controller = WindowInsetsControllerCompat(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun TimberlineWebView(modifier: Modifier = Modifier) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current

  val webView = remember(context) {
    WebView(context).apply {
      setBackgroundColor(Color.parseColor("#1C2E3A"))
      setLayerType(View.LAYER_TYPE_HARDWARE, null)
      isVerticalScrollBarEnabled = false
      isHorizontalScrollBarEnabled = false
      overScrollMode = View.OVER_SCROLL_NEVER

      settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        mediaPlaybackRequiresUserGesture = false
        allowFileAccess = false
        allowContentAccess = false
        cacheMode = WebSettings.LOAD_NO_CACHE
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        useWideViewPort = true
        loadWithOverviewMode = true
        setSupportZoom(false)
        builtInZoomControls = false
        displayZoomControls = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          safeBrowsingEnabled = false
        }
      }

      webChromeClient = WebChromeClient()
      webViewClient = LocalAssetsWebViewClient(context.assets)
      loadUrl(ENTRY_URL)
    }
  }

  DisposableEffect(lifecycleOwner, webView) {
    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_RESUME -> {
          webView.onResume()
          webView.resumeTimers()
        }
        Lifecycle.Event.ON_PAUSE -> {
          webView.onPause()
          webView.pauseTimers()
        }
        else -> Unit
      }
    }
    lifecycleOwner.lifecycle.addObserver(observer)

    onDispose {
      lifecycleOwner.lifecycle.removeObserver(observer)
      webView.stopLoading()
      webView.destroy()
    }
  }

  AndroidView(
    factory = { webView },
    modifier = modifier
  )
}

/**
 * Serves bundled game files from app/src/main/assets strictly offline with
 * proper MIME types and blocks all external navigation.
 */
private class LocalAssetsWebViewClient(
  private val assets: AssetManager
) : WebViewClient() {

  override fun shouldInterceptRequest(
    view: WebView?,
    request: WebResourceRequest?
  ): WebResourceResponse? {
    val uri = request?.url ?: return null
    return serveLocalAsset(uri)
  }

  override fun shouldOverrideUrlLoading(
    view: WebView?,
    request: WebResourceRequest?
  ): Boolean {
    val host = request?.url?.host
    return host != "appassets.androidplatform.net"
  }

  private fun serveLocalAsset(uri: Uri): WebResourceResponse {
    if (uri.scheme != "https" || uri.host != "appassets.androidplatform.net") {
      return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
    }
    val rawPath = uri.path ?: ""
    if (rawPath == "/favicon.ico") {
      return WebResourceResponse("text/plain", "utf-8", 204, "No Content", emptyMap(), null)
    }
    val assetPath = rawPath.removePrefix("/assets/").removePrefix("/")
    if (assetPath.contains("..") || assetPath.isEmpty()) {
      return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
    }

    return try {
      val stream = assets.open(assetPath)
      val mime = guessMimeType(assetPath)
      WebResourceResponse(mime, "utf-8", stream)
    } catch (_: IOException) {
      WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
    }
  }

  private fun guessMimeType(path: String): String = when {
    path.endsWith(".html", ignoreCase = true) -> "text/html"
    path.endsWith(".css", ignoreCase = true) -> "text/css"
    path.endsWith(".js", ignoreCase = true) -> "application/javascript"
    path.endsWith(".json", ignoreCase = true) -> "application/json"
    path.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
    path.endsWith(".png", ignoreCase = true) -> "image/png"
    path.endsWith(".jpg", ignoreCase = true) || path.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
    else -> "application/octet-stream"
  }
}
