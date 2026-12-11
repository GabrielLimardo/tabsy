package app.tabsy;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Extras nativos de Tabsy+:
 * - pinIcon: agrega a la pantalla de inicio un acceso directo con un ícono alternativo
 *   (sin tocar el ícono original de la app: el usuario quita el viejo si quiere).
 * - setWidget: guarda el texto que muestra el widget de saldo y lo refresca.
 */
@CapacitorPlugin(name = "TabsyNative")
public class TabsyNativePlugin extends Plugin {

    static final String PREFS = "tabsy_widget";

    @PluginMethod
    public void pinIcon(PluginCall call) {
        Context ctx = getContext();
        String variant = call.getString("variant", "light");
        int res = "night".equals(variant) ? R.mipmap.ic_launcher_night : R.mipmap.ic_launcher_light;
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(ctx)) {
            call.reject("unsupported");
            return;
        }
        Intent open = new Intent(ctx, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        ShortcutInfoCompat info = new ShortcutInfoCompat.Builder(ctx, "tabsy-icon-" + variant)
            .setShortLabel(call.getString("label", "Tabsy"))
            .setIcon(IconCompat.createWithResource(ctx, res))
            .setIntent(open)
            .build();
        boolean ok = ShortcutManagerCompat.requestPinShortcut(ctx, info, null);
        JSObject r = new JSObject();
        r.put("requested", ok);
        call.resolve(r);
    }

    @PluginMethod
    public void setWidget(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        e.putString("title", call.getString("title", "Tabsy"));
        e.putString("subtitle", call.getString("subtitle", ""));
        JSArray lines = call.getArray("lines", new JSArray());
        StringBuilder sb = new StringBuilder();
        try {
            for (int i = 0; i < lines.length() && i < 4; i++) {
                if (i > 0) sb.append('\n');
                sb.append(lines.getString(i));
            }
        } catch (JSONException ignored) {
            // una línea rara no frena al resto
        }
        e.putString("lines", sb.toString());
        e.apply();
        BalanceWidget.refreshAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void hasWidget(PluginCall call) {
        Context ctx = getContext();
        int[] ids = AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, BalanceWidget.class));
        JSObject r = new JSObject();
        r.put("count", ids.length);
        call.resolve(r);
    }
}
