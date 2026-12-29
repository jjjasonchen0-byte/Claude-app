package app.meetfair.meet;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager.LayoutParams;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.window.SplashScreenView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/** Meet on Android: the web app (www/, see scripts/build-app.mjs) in Capacitor's shell. */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CalendarPlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() == null) return; // (no WebView on this phone: Capacitor says so on screen)
        WebView page = getBridge().getWebView();

        // The page fills the whole screen, under the phone's bars (Android 15 and later do this by themselves).
        EdgeToEdge.enable(this);

        // The keyboard comes up over the page, which makes room for it itself (public/js/native.js). Before
        // Android 11 a phone doesn't say how tall a keyboard like that is, so there the page shrinks to above it.
        getWindow().setSoftInputMode(
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? LayoutParams.SOFT_INPUT_ADJUST_NOTHING : LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        );

        // The launch screen goes at once, without Android's own fade, onto the same picture: first drawn behind
        // the page (see-through until it has drawn), then by the page, which turns the icon into the start screen.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getSplashScreen().setOnExitAnimationListener(SplashScreenView::remove);
        }
        ((View) page.getParent()).setBackgroundResource(R.drawable.launch);
        page.setBackgroundColor(Color.TRANSPARENT);
        LaunchOffset offset = new LaunchOffset();
        page.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> offset.measure(v));
        page.addJavascriptInterface(offset, "MeetLaunch");

        // Back (the gesture or the button) is the page's: it closes what is open and goes back a page
        // (public/js/app.js: initBack). With nothing left to go back from it leaves the app, which stays as it was.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (page.canGoBack()) page.goBack();
                else moveTaskToBack(true);
            }
        });
    }

    /**
     * How far (in the page's px) the middle of the screen, where the launch screen has the icon, is from the
     * page's own: none where the page fills the screen; with a WebView older than 140 Capacitor keeps the page
     * between the phone's bars. The page puts its copy of the icon there (public/js/launch.js).
     */
    private static final class LaunchOffset {

        private volatile float dy = 0;

        void measure(View page) {
            int[] at = new int[2];
            page.getLocationInWindow(at);
            dy = (page.getRootView().getHeight() / 2f - at[1] - page.getHeight() / 2f) / page.getResources().getDisplayMetrics().density;
        }

        @JavascriptInterface
        public float offset() {
            return dy;
        }
    }
}
