package com.gym.app

import com.gym.app.ui.screens.signupProblem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SignupFormTest {
    private val pw = "long-enough-pw"

    @Test fun acceptsACompleteForm() = assertNull(signupProblem("Sam", "sam@example.com", pw, pw, true))

    @Test fun requiresTheNoRecoveryAcknowledgement() =
        assertEquals("Please confirm you understand your password can't be recovered.", signupProblem("Sam", "sam@example.com", pw, pw, false))

    @Test fun rejectsShortOrMismatchedPasswordsAndBadEmail() {
        assertEquals("Use at least 10 characters for your password.", signupProblem("Sam", "sam@example.com", "short", "short", true))
        assertEquals("The passwords don't match.", signupProblem("Sam", "sam@example.com", pw, "$pw!", true))
        assertEquals("Enter a valid email.", signupProblem("Sam", "sam@example", pw, pw, true))
        assertEquals("Enter your name.", signupProblem(" ", "sam@example.com", pw, pw, true))
    }
}
