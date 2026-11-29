package com.gym.app

import com.gym.app.ui.screens.AccountRules
import com.gym.app.ui.screens.AdminLink
import com.gym.app.ui.screens.classifyAdminLink
import com.gym.app.update.AppUpdater
import com.gym.app.update.UpdateManifest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateAndAdminTest {
    private val sha = "a".repeat(64)

    @Test fun updateDownloadsFromTheGymServerOnly() {
        val m = UpdateManifest.parse("""{"versionCode":9,"versionName":"1.4.1","file":"DTGym.apk","sha256":"$sha"}""")!!
        assertEquals("https://gym.example/downloads/DTGym.apk", AppUpdater.downloadUrl("https://gym.example/", m))
        assertNull(UpdateManifest.parse("""{"versionCode":9,"file":"../evil.apk","sha256":"$sha"}"""))
    }

    @Test fun parsesAValidManifestAndComparesVersions() {
        val m = UpdateManifest.parse("""{"versionCode":6,"versionName":"1.3.0","file":"DTGym.apk","sha256":"${sha.uppercase()}","notes":"New"}""")
        assertNotNull(m)
        assertEquals(sha, m!!.sha256)
        assertTrue(m.isNewerThan(5))
        assertFalse(m.isNewerThan(6))
    }

    @Test fun rejectsManifestsThatCouldPointAnywhereElse() {
        assertNull(UpdateManifest.parse("""{"versionCode":6,"file":"../evil.apk","sha256":"$sha"}"""))
        assertNull(UpdateManifest.parse("""{"versionCode":6,"file":"https://x.y/a.apk","sha256":"$sha"}"""))
        assertNull(UpdateManifest.parse("""{"versionCode":6,"file":"DTGym.apk","sha256":"short"}"""))
        assertNull(UpdateManifest.parse("""{"versionCode":0,"file":"DTGym.apk","sha256":"$sha"}"""))
        assertNull(UpdateManifest.parse("not json"))
    }

    @Test fun adminWebViewStaysOnThisServersAdminPages() {
        val base = "https://gyms.example.test"
        assertEquals(AdminLink.STAY, classifyAdminLink(base, "$base/admin/"))
        assertEquals(AdminLink.STAY, classifyAdminLink(base, "$base/admin/members"))
        assertEquals(AdminLink.LEAVE_TO_APP, classifyAdminLink(base, "$base/workouts"))
        assertEquals(AdminLink.LEAVE_TO_APP, classifyAdminLink(base, "$base/administrator"))
        assertEquals(AdminLink.EXTERNAL, classifyAdminLink(base, "https://evil.example/admin/"))
        assertEquals(AdminLink.EXTERNAL, classifyAdminLink(base, "http://gyms.example.test/admin/"))
        assertEquals(AdminLink.EXTERNAL, classifyAdminLink(base, "https://gyms.example.test:8443/admin/"))
    }

    @Test fun accountRulesMatchTheServer() {
        assertNull(AccountRules.nameProblem("Sam"))
        assertNotNull(AccountRules.nameProblem("   "))
        assertNotNull(AccountRules.emailProblem("not-an-email", "pw"))
        assertNotNull(AccountRules.emailProblem("sam@example.com", ""))
        assertNull(AccountRules.emailProblem("sam@example.com", "pw"))
        assertNotNull(AccountRules.passwordProblem("old", "short", "short"))
        assertNotNull(AccountRules.passwordProblem("old", "long-enough-1", "long-enough-2"))
        assertNotNull(AccountRules.passwordProblem("", "long-enough-1", "long-enough-1"))
        assertNull(AccountRules.passwordProblem("old", "long-enough-1", "long-enough-1"))
    }
}
