package app.dorak.clinic;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DorakLiveActivityPlugin.class); // the app's own plugin: the live queue outside the app
        super.onCreate(savedInstanceState);
    }
}
