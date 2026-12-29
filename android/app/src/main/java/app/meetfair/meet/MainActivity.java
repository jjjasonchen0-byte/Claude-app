package app.meetfair.meet;

import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowManager.LayoutParams;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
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

        // The launch screen goes with the window's first frame, without Android's own fade, onto the same picture
        // over the page. (Capacitor's splash plugin, left out in capacitor.config.json, would hold it until the
        // page is up. Android gives an app two seconds to take it down, and a phone busy with the page can miss
        // that: then the icon fades out and the page slides in.) The picture goes in turn once the page's own copy
        // of it is really on screen.
        String tried = getIntent().getStringExtra("try"); // (an experiment: see test/android-launch.mjs)
        String way = tried == null ? "A" : tried;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !way.equals("B")) {
            getSplashScreen().setOnExitAnimationListener((view) -> {
                Log.i("Meet", "Android's launch screen goes");
                if (way.equals("D")) view.postOnAnimation(view::remove);
                else view.remove();
            });
        }
        page.setBackgroundColor(getColor(R.color.launch));
        page.addJavascriptInterface(new Launch(page, way), "MeetLaunch");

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

    /** The app opening, for the page (public/js/launch.js): window.MeetLaunch there. */
    private final class Launch {

        private final WebView page;
        private final View screen = getWindow().getDecorView();
        private Drawable picture = getDrawable(R.drawable.launch);
        private volatile float dy = 0;

        private final String way;
        private View cover;

        @JavascriptInterface
        public void probe(String what) {
            runOnUiThread(() -> {
                if (what.equals("page")) page.invalidate();
                if (what.equals("screen")) screen.invalidate();
                if (what.equals("layout")) screen.requestLayout();
                if (what.equals("pause")) { page.onPause(); page.postDelayed(page::onResume, 500); }
                if (what.equals("hide")) { page.setVisibility(View.INVISIBLE); page.postDelayed(() -> page.setVisibility(View.VISIBLE), 500); }
                if (what.equals("gone")) { page.setVisibility(View.GONE); page.postDelayed(() -> page.setVisibility(View.VISIBLE), 500); }
                if (what.equals("detach")) {
                    android.view.ViewGroup in = (android.view.ViewGroup) page.getParent();
                    int i = in.indexOfChild(page);
                    android.view.ViewGroup.LayoutParams lp = page.getLayoutParams();
                    in.removeView(page);
                    page.postDelayed(() -> in.addView(page, i, lp), 500);
                }
                if (what.equals("copy")) {
                    android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(screen.getWidth(), screen.getHeight(), android.graphics.Bitmap.Config.ARGB_8888);
                    android.view.PixelCopy.request(getWindow(), b, (r) -> {
                        StringBuilder o = new StringBuilder("The window holds (" + r + "):");
                        for (float[] at : new float[][] { { .02f, .3f }, { .5f, .3f }, { .5f, .5f }, { .5f, .75f }, { .2f, .65f }, { .5f, .9f } }) o.append(" ").append(Integer.toHexString(b.getPixel((int) (at[0] * b.getWidth()), (int) (at[1] * b.getHeight()))));
                        Log.i("Meet", o.toString());
                    }, new android.os.Handler(android.os.Looper.getMainLooper()));
                }
            });
        }

        Launch(WebView page, String way) {
            this.page = page;
            this.way = way;
            Log.i("Meet", "Trying " + way);
            if (way.equals("W")) page.setWillNotDraw(true);
            if (way.equals("E")) page.setVisibility(View.INVISIBLE);
            if (way.equals("C")) {
                cover = new View(MainActivity.this);
                cover.setBackground(picture);
                addContentView(cover, new android.view.ViewGroup.LayoutParams(-1, -1));
            } else screen.getOverlay().add(picture);
            screen.postDelayed(() -> done("the time limit"), 20000); // (whatever happens: never left covering the app)
            screen.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> { if (picture != null && cover == null) picture.setBounds(0, 0, r - l, b - t); });
            page.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
                int[] at = new int[2];
                v.getLocationInWindow(at);
                dy = (screen.getHeight() / 2f - at[1] - v.getHeight() / 2f) / getResources().getDisplayMetrics().density;
            });
        }

        /**
         * How far (in the page's px) the middle of the screen, where the icon is, is from the page's own: none
         * where the page fills the screen; with a WebView older than 140 Capacitor keeps the page between the
         * phone's bars.
         */
        @JavascriptInterface
        public float offset() {
            return dy;
        }

        /** The page has its copy of the picture up: once that's on screen, ours goes and the page is told (window.meetLaunched). */
        @JavascriptInterface
        public void shown() {
            Log.i("Meet", "The page has its picture up");
            runOnUiThread(() -> {
                page.setWillNotDraw(false);
                page.setVisibility(View.VISIBLE);
                page.invalidate();
                page.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long id) {
                        page.postOnAnimation(() -> page.postOnAnimation(() -> done("on screen")));
                    }
                });
                page.postDelayed(() -> done("the page's time limit"), 5000);
            });
        }

        private void done(String why) {
            if (picture == null) return;
            Log.i("Meet", "The launch picture goes: " + why);
            if (cover != null) ((android.view.ViewGroup) cover.getParent()).removeView(cover);
            else screen.getOverlay().remove(picture);
            picture = null;
            page.evaluateJavascript("window.meetLaunched?.()", null);
        }
    }
}
