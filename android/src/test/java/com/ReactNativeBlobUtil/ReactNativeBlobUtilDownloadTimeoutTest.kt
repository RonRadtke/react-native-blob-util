package com.ReactNativeBlobUtil

import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.Closeable
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.Collections
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * `timeout` bounds each read of a download, also of one that is written to a file.
 * A download to a file had no read timeout, so one whose server stopped sending
 * never ended: no progress, no rejection (#512). OkHttp's read timeout is the longest
 * wait for the next bytes, not a limit on the whole download, so a slow download
 * that keeps moving is not cut off.
 *
 * The clients here get their timeouts from applyTimeouts, as
 * ReactNativeBlobUtilReq's own do, and read the body through byteStream(), as a
 * download to a file does. The server is a local one that sends the body one byte
 * at a time.
 */
class ReactNativeBlobUtilDownloadTimeoutTest {

    /**
     * An HTTP/1.1 server that announces a body of [length] bytes and sends [sent]
     * of them, one every [gapMillis]. When [sent] is less than [length] it then
     * sends nothing more and keeps the connection open.
     */
    private class Server(
        private val length: Int,
        private val sent: Int,
        private val gapMillis: Long,
    ) : Closeable {
        private val socket = ServerSocket(0, 50, InetAddress.getLoopbackAddress())
        private val accepted = Collections.synchronizedList(mutableListOf<Socket>())
        val url = "http://127.0.0.1:${socket.localPort}/"

        init {
            thread(isDaemon = true) {
                while (!socket.isClosed) {
                    val client = try {
                        socket.accept()
                    } catch (e: IOException) {
                        break
                    }
                    accepted.add(client)
                    thread(isDaemon = true) { serve(client) }
                }
            }
        }

        private fun serve(client: Socket) = try {
            client.use {
                val input = client.getInputStream()
                val head = StringBuilder()
                while (!head.endsWith("\r\n\r\n")) {
                    val b = input.read()
                    if (b == -1) return@use
                    head.append(b.toChar())
                }
                val out = client.getOutputStream()
                out.write("HTTP/1.1 200 OK\r\nContent-Length: $length\r\n\r\n".toByteArray())
                out.flush()
                repeat(sent) {
                    Thread.sleep(gapMillis)
                    out.write('x'.code)
                    out.flush()
                }
                // Read until the client gives up and closes.
                if (sent < length) while (input.read() != -1) {}
            }
        } catch (e: IOException) {
        } catch (e: InterruptedException) {
        }

        override fun close() {
            socket.close()
            synchronized(accepted) { accepted.forEach { it.close() } }
        }
    }

    private val servers = mutableListOf<Server>()

    private fun server(length: Int, sent: Int, gapMillis: Long) = Server(length, sent, gapMillis).also { servers.add(it) }

    @After
    fun stop() {
        servers.forEach { it.close() }
    }

    /** React Native's base client, which every request's client derives from, has no timeouts. */
    private fun client(timeoutMillis: Long): OkHttpClient = ReactNativeBlobUtilReq.applyTimeouts(
        OkHttpClient.Builder()
            .connectTimeout(0, TimeUnit.MILLISECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .writeTimeout(0, TimeUnit.MILLISECONDS),
        timeoutMillis,
    ).build()

    /** Downloads [url] and returns the size of the body, or the exception that ended it. */
    private fun download(url: String, timeoutMillis: Long): CompletableFuture<Result<Int>> {
        val result = CompletableFuture<Result<Int>>()
        thread(isDaemon = true) {
            result.complete(runCatching {
                client(timeoutMillis).newCall(Request.Builder().url(url).build()).execute().use { response ->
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
            })
        }
        return result
    }

    // Without a read timeout this download is still waiting when the test gives up.
    @Test
    fun `a download whose server stops sending times out`() {
        val server = server(length = 1000, sent = 10, gapMillis = 10)
        val result = download(server.url, timeoutMillis = 500).get(10, TimeUnit.SECONDS)
        assertThrows(SocketTimeoutException::class.java) { result.getOrThrow() }
    }

    // 20 bytes, one every 100 ms: the download takes 2 s, four times the timeout,
    // and no read waits longer than the timeout.
    @Test
    fun `a slow download that takes longer than the timeout finishes`() {
        val server = server(length = 20, sent = 20, gapMillis = 100)
        val started = System.nanoTime()
        val result = download(server.url, timeoutMillis = 500).get(10, TimeUnit.SECONDS)
        val took = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)
        assertEquals(20, result.getOrThrow())
        assertTrue("took $took ms", took > 500)
    }
}
