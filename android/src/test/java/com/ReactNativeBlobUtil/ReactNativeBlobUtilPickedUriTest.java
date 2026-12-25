package com.ReactNativeBlobUtil;

import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/**
 * Which URIs of the picker are accepted. Any app can be the picker, so it could name
 * a private file of this app as "the file the user picked". The same cases as the
 * Kotlin test on master.
 */
public class ReactNativeBlobUtilPickedUriTest {

    private static String refusal(String scheme, String authority) {
        return ReactNativeBlobUtilUtils.pickedUriRefusal(scheme, authority, "com.example.app.provider"::equals);
    }

    @Test
    public void aUriOfAnotherAppsProviderIsAccepted() {
        assertNull(refusal("content", "com.android.providers.media.documents"));
        assertNull(refusal("content", "0@com.android.externalstorage.documents"));
    }

    @Test
    public void aUriThatIsNotContentIsRefused() {
        for (String scheme : new String[]{"file", "FILE", "Content", "android.resource", "http", "", null}) {
            assertNotNull(scheme, refusal(scheme, "com.android.providers.media.documents"));
        }
    }

    @Test
    public void aUriOfThisAppsOwnProviderIsRefused() {
        assertNotNull(refusal("content", "com.example.app.provider"));
        assertNotNull(refusal("content", "10@com.example.app.provider"));
    }

    @Test
    public void aUriWithoutAProviderIsRefused() {
        assertNotNull(refusal("content", null));
        assertNotNull(refusal("content", ""));
        assertNotNull(refusal("content", "10@"));
    }
}
