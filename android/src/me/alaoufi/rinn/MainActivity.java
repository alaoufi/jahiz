package me.alaoufi.rinn;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** غلاف WebView لموقع رِنّ: يفتح شاشة المحل أو الإدارة العامة حسب النسخة، ويبقى داخل نطاق الموقع. */
public class MainActivity extends Activity {
    private static final int FILE = 1, CAMERA = 2, LOCATION = 3;
    private WebView web;
    private String host;
    private ValueCallback<Uri[]> filePick;
    private PermissionRequest cameraAsk;
    private String geoOrigin;
    private GeolocationPermissions.Callback geoAsk;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String start = getString(R.string.start_url);
        host = Uri.parse(start).getHost();
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT); // يحترم تعليمات الموقع: الصفحات دائمًا من الخادم
        s.setTextZoom(100); // حجم خط الموقع كما صُمّم، لا حسب تكبير خط الجوال
        CookieManager.getInstance().setAcceptCookie(true);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("https".equals(u.getScheme()) && host.equals(u.getHost())) return false;
                // الروابط الخارجية (الخرائط مثلًا) تُفتح في متصفح الجوال
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
            @Override
            public void onPageFinished(WebView v, String url) { CookieManager.getInstance().flush(); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (filePick != null) filePick.onReceiveValue(null);
                filePick = cb;
                try { startActivityForResult(p.createIntent(), FILE); } catch (Exception e) { filePick = null; return false; }
                return true;
            }
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                // الكاميرا لمسح بطاقة العميل، ولموقعنا فقط
                if (!host.equals(r.getOrigin().getHost())) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) r.grant(r.getResources());
                else { cameraAsk = r; requestPermissions(new String[] { Manifest.permission.CAMERA }, CAMERA); }
            }
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (!host.equals(Uri.parse(origin).getHost())) { cb.invoke(origin, false, false); return; }
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) cb.invoke(origin, true, false);
                else { geoOrigin = origin; geoAsk = cb; requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION }, LOCATION); }
            }
        });
        if (state != null) web.restoreState(state); else web.loadUrl(start);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == CAMERA && cameraAsk != null) {
            if (ok) cameraAsk.grant(cameraAsk.getResources()); else cameraAsk.deny();
            cameraAsk = null;
        } else if (code == LOCATION && geoAsk != null) {
            geoAsk.invoke(geoOrigin, ok, false);
            geoAsk = null;
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != FILE || filePick == null) return;
        filePick.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        filePick = null;
    }

    // التطبيق يعرض الموقع نفسه، فكل تحديث للموقع يصله تلقائيًا. عند العودة بعد غياب نعيد التحميل لنأخذ أحدث نسخة
    private long pausedAt;
    @Override
    protected void onPause() { super.onPause(); pausedAt = System.currentTimeMillis(); }
    @Override
    protected void onResume() {
        super.onResume();
        if (pausedAt > 0 && System.currentTimeMillis() - pausedAt > 3 * 60 * 1000) web.reload();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
