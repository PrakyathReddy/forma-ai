import XCTest

final class StudioTests: XCTestCase {
    @MainActor
    private func openStudio(largeText: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        if largeText {
            app.launchArguments = [
                "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL",
            ]
        }
        app.launch()
        XCTAssertTrue(app.buttons["startWorkout"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.buttons["startWorkout"].isHittable)
        XCTAssertEqual(app.buttons["startWorkout"].label, "Start test workout")
        XCTAssertTrue(app.buttons["editSet"].isHittable)
        // Verify the live default without opening the simulator microphone.
        app.buttons["editSet"].tap()
        let voice = app.switches["coachVoice"].firstMatch
        XCTAssertTrue(voice.waitForExistence(timeout: 4))
        XCTAssertEqual(voice.value as? String, "1")
        if !voice.isHittable { app.swipeUp() }
        voice.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertEqual(voice.value as? String, "0")
        app.buttons["applyChanges"].tap()
        return app
    }

    @MainActor
    func testOneTapAndReview() {
        let app = openStudio()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Push-up")
        app.buttons["startWorkout"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 20))
        XCTAssertEqual(app.staticTexts["setTitle"].label,"Set complete")
        XCTAssertTrue(app.buttons["review-2"].exists)
        XCTAssertFalse(app.staticTexts["line-welcome"].exists)
        app.buttons["home"].tap()
        XCTAssertTrue(app.buttons["startWorkout"].waitForExistence(timeout: 4))
    }

    @MainActor
    func testEditedSetAndRepeat() {
        let app = openStudio()
        app.buttons["editSet"].tap()
        app.buttons["move-6"].tap()
        app.buttons["Decrease reps"].tap()
        app.buttons["Decrease reps"].tap()
        XCTAssertFalse(app.buttons["Decrease reps"].isEnabled)
        app.buttons["applyChanges"].tap()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Standing curl")
        XCTAssertTrue(app.staticTexts["setTarget"].label.hasPrefix("1 rep "))
        XCTAssertEqual(app.buttons["startWorkout"].label, "Start test workout")
        app.buttons["startWorkout"].tap()
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["setTitle"].label, "Set complete")
        XCTAssertFalse(app.buttons["review-2"].exists)
        XCTAssertTrue(app.staticTexts["Lift"].isHittable)
        XCTAssertTrue(app.staticTexts["Lower"].isHittable)
        app.buttons["repeatSet"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 10))
        app.buttons["home"].tap()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Standing curl")
        app.buttons["editSet"].tap()
        app.buttons["move-1"].tap()
        app.buttons["applyChanges"].tap()
        XCTAssertEqual(app.buttons["startWorkout"].label, "Start test workout")
    }

    @MainActor
    func testRemainingExerciseSelectionsPlayToCompletion() {
        let app = openStudio()
        for (id, title) in [(0, "Bodyweight squat"), (40, "Romanian deadlift"), (48, "Overhead press")] {
            app.buttons["editSet"].tap()
            app.buttons["move-\(id)"].tap()
            if id == 0 {
                app.buttons["Decrease reps"].tap()
                app.buttons["Decrease reps"].tap()
            }
            app.buttons["applyChanges"].tap()
            XCTAssertEqual(app.staticTexts["exerciseName"].label, title)
            XCTAssertTrue(app.staticTexts["setTarget"].label.hasPrefix("1 rep "))
            app.buttons["startWorkout"].tap()
            XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 10))
            XCTAssertEqual(app.staticTexts["setTitle"].label, "Set complete")
            XCTAssertTrue(app.staticTexts["Lift"].isHittable)
            app.buttons["home"].tap()
        }
    }

    @MainActor
    func testPauseAfterFirstRepAndResume() {
        let app = openStudio()
        app.buttons["startWorkout"].tap()
        XCTAssertFalse(app.buttons["demoSound"].exists)
        let first = NSPredicate(format: "label == '1'")
        let count = app.staticTexts["count"]
        let firstRep = XCTNSPredicateExpectation(predicate: first, object: count)
        XCTAssertEqual(XCTWaiter.wait(for: [firstRep], timeout: 8), .completed)
        app.buttons["pauseResume"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].label.contains("Resume"))
        XCTAssertEqual(count.label, "1")
        app.buttons["pauseResume"].tap()
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == '2'"), object: count)], timeout: 8), .completed)
        XCTAssertEqual(count.label, "2")
        app.buttons["endSet"].tap()
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 4))
        XCTAssertEqual(app.staticTexts["setTitle"].label, "Set ended")
        app.buttons["repeatSet"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].waitForExistence(timeout: 4))
        XCTAssertEqual(app.staticTexts["target"].label, "/ 3")
        app.buttons["endSet"].tap()
    }

    @MainActor
    func testCancelAndCloseEarly() {
        let app = openStudio()
        app.buttons["editSet"].tap()
        app.buttons["move-0"].tap()
        app.buttons["Increase reps"].tap()
        app.buttons["cancelChanges"].tap()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Push-up")
        XCTAssertTrue(app.staticTexts["setTarget"].label.contains("3 reps"))
        app.buttons["startWorkout"].tap()
        app.buttons["endSet"].tap()
        XCTAssertTrue(app.buttons["startWorkout"].waitForExistence(timeout: 4))
    }

    @MainActor
    func testLargeTypeStartIsVisibleWithoutScrolling() {
        let app = openStudio(largeText: true)
        XCTAssertTrue(app.staticTexts["exerciseName"].isHittable)
        XCTAssertTrue(app.staticTexts["setTarget"].isHittable)
        XCTAssertLessThan(app.staticTexts["setTarget"].frame.maxY, app.buttons["startWorkout"].frame.minY)
        app.buttons["startWorkout"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["pauseResume"].isHittable)
    }
}
