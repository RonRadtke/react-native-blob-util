package com.ReactNativeBlobUtil;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.junit.After;
import org.junit.Test;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * `timeout` bounds each read of a download to a file. It had no read timeout, so
 * one whose server stopped sending never ended (#512). The timeout is the longest
 * wait for the next bytes, so a slow download that keeps moving is not cut off.
 * The same cases as the Kotlin test on master.
 */
public class ReactNativeBlobUtilDownloadTimeoutTest {

    private ServerSocket server;

    @After
    public void stop() throws IOException {
        server.close();
    }

    /**
     * Starts an HTTP/1.1 server that announces a body of `length` bytes and sends
     * `sent` of them, one every `gapMillis`. It then keeps the connection open.
     */
    private String serve(final int length, final int sent, final long gapMillis) throws IOException {
        server = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        Thread thread = new Thread(() -> {
            try (Socket client = server.accept()) {
                InputStream input = client.getInputStream();
                StringBuilder head = new StringBuilder();
                while (head.indexOf("\r\n\r\n") == -1) {
                    head.append((char) input.read());
                }
                OutputStream out = client.getOutputStream();
                out.write(("HTTP/1.1 200 OK\r\nContent-Length: " + length + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                for (int i = 0; i < sent; i++) {
                    Thread.sleep(gapMillis);
                    out.write('x');
                    out.flush();
                }
                // Read until the client closes.
                while (input.read() != -1) { }
            } catch (IOException | InterruptedException ignored) {
            }
        });
        thread.setDaemon(true);
        thread.start();
        return "http://127.0.0.1:" + server.getLocalPort() + "/";
    }

    /** Reads the body as a download to a file does, and returns its size. */
    private static int download(String url, long timeoutMillis) throws IOException {
        // React Native's base client has no timeouts.
        OkHttpClient.Builder base = new OkHttpClient.Builder()
            .connectTimeout(0, TimeUnit.MILLISECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(0, TimeUnit.MILLISECONDS);
        OkHttpClient client = ReactNativeBlobUtilReq.applyTimeouts(base, timeoutMillis).build();
        try (Response response = client.newCall(new Request.Builder().url(url).build()).execute()) {
            InputStream stream = response.body().byteStream();
            byte[] buffer = new byte[65536];
            int size = 0;
            int read;
            while ((read = stream.read(buffer)) != -1) {
                size += read;
            }
            return size;
        }
    }

    // Without a read timeout this download waits until the test's own timeout.
    @Test(timeout = 10_000)
    public void aDownloadWhoseServerStopsSendingTimesOut() throws IOException {
        String url = serve(1000, 10, 10);
        assertThrows(SocketTimeoutException.class, () -> download(url, 500));
    }

    // 20 bytes, one every 100 ms: 2 s in all, four times the timeout.
    @Test(timeout = 10_000)
    public void aSlowDownloadThatTakesLongerThanTheTimeoutFinishes() throws IOException {
        assertEquals(20, download(serve(20, 20, 100), 500));
    }
}
