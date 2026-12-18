package com.ReactNativeBlobUtil

import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.Closeable
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * `timeout` bounds each read of a download to a file. It had no read timeout, so
 * one whose server stopped sending never ended (#512). The timeout is the longest
 * wait for the next bytes, so a slow download that keeps moving is not cut off.
 */
class ReactNativeBlobUtilDownloadTimeoutTest {

    /**
     * An HTTP/1.1 server that announces a body of [length] bytes and sends [sent]
     * of them, one every [gapMillis]. It then keeps the connection open.
     */
    private class Server(length: Int, sent: Int, gapMillis: Long) : Closeable {
        private val socket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
        val url = "http://127.0.0.1:${socket.localPort}/"

        init {
            thread(isDaemon = true) {
                try {
                    socket.accept().use { client ->
                        val input = client.getInputStream()
                        val head = StringBuilder()
                        while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
                        val out = client.getOutputStream()
                        out.write("HTTP/1.1 200 OK\r\nContent-Length: $length\r\n\r\n".toByteArray())
                        repeat(sent) {
                            Thread.sleep(gapMillis)
                            out.write('x'.code)
                            out.flush()
                        }
                        // Read until the client closes.
                        while (input.read() != -1) {}
                    }
                } catch (e: IOException) {
                }
            }
        }

        override fun close() = socket.close()
    }

    private var server: Server? = null

    @After
    fun stop() {
        server?.close()
    }

    /** Downloads from [server] as a download to a file does, and returns the size of the body. */
    private fun download(server: Server, timeoutMillis: Long): Int {
        this.server = server
        // React Native's base client has no timeouts.
        val base = OkHttpClient.Builder()
            .connectTimeout(0, TimeUnit.MILLISECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(0, TimeUnit.MILLISECONDS)
        val client = ReactNativeBlobUtilReq.applyTimeouts(base, timeoutMillis).build()
        return client.newCall(Request.Builder().url(server.url).build()).execute().use { response ->
            val stream = response.body!!.byteStream()
            val buffer = ByteArray(65536)
            var size = 0
            while (true) {
                val read = stream.read(buffer)
                if (read == -1) break
                size += read
            }
            size
        }
    }

    // Without a read timeout this download waits until the test's own timeout.
    @Test(timeout = 10_000)
    fun `a download whose server stops sending times out`() {
        assertThrows(SocketTimeoutException::class.java) {
            download(Server(length = 1000, sent = 10, gapMillis = 10), timeoutMillis = 500)
        }
    }

    // 20 bytes, one every 100 ms: 2 s in all, four times the timeout.
    @Test(timeout = 10_000)
    fun `a slow download that takes longer than the timeout finishes`() {
        assertEquals(20, download(Server(length = 20, sent = 20, gapMillis = 100), timeoutMillis = 500))
    }
}
