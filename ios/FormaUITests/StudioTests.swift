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
        return app
    }

    @MainActor
    func testOneTapAndReview() {
        let app = openStudio()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Push-up coaching")
        app.buttons["startWorkout"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].waitForExistence(timeout: 3))
        XCTAssertTrue(app.staticTexts["line-cue"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["line-evidence"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["line-limit"].waitForExistence(timeout: 12))
        XCTAssertEqual(app.staticTexts["translation"].label, "I only have 20 seconds left.")
        XCTAssertTrue(app.staticTexts["line-offer"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["banked"].label.hasPrefix("2 kept"))
        XCTAssertTrue(app.staticTexts["line-retry"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["target"].label, "/ 3")
        XCTAssertTrue(app.staticTexts["line-progress"].waitForExistence(timeout: 12))
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 12))
        XCTAssertEqual(app.staticTexts["setTitle"].label, "Set complete")
        XCTAssertEqual(app.staticTexts["comparison"].label, "24° → 0°")
        XCTAssertTrue(app.buttons["replayComparison"].isHittable)
        let replay = app.buttons["replayComparison"]
        let ended = XCTNSPredicateExpectation(
            predicate: NSPredicate(format: "label == 'Replay both reps at half speed'"), object: replay)
        XCTAssertEqual(XCTWaiter.wait(for: [ended], timeout: 12), .completed)
        replay.tap()
        XCTAssertEqual(replay.label, "Show measured frames")
        app.buttons["review-2"].tap()
        XCTAssertEqual(app.staticTexts["comparison"].label, "24° → 24°")
        app.buttons["review-1"].tap()
        XCTAssertFalse(app.staticTexts["comparison"].exists)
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
        XCTAssertEqual(app.buttons["startWorkout"].label, "Start test set")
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
        app.buttons["guidedWorkout"].tap()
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
        let sound = app.buttons["demoSound"]
        XCTAssertTrue(sound.waitForExistence(timeout: 3))
        sound.tap()
        XCTAssertEqual(sound.label, "Unmute demo")
        let first = NSPredicate(format: "label == '1'")
        let count = app.staticTexts["count"]
        let firstRep = XCTNSPredicateExpectation(predicate: first, object: count)
        XCTAssertEqual(XCTWaiter.wait(for: [firstRep], timeout: 8), .completed)
        app.buttons["pauseResume"].tap()
        XCTAssertTrue(app.buttons["pauseResume"].label.contains("Resume"))
        XCTAssertEqual(count.label, "1")
        app.buttons["pauseResume"].tap()
        XCTAssertTrue(app.staticTexts["line-cue"].waitForExistence(timeout: 8))
        XCTAssertEqual(count.label, "2")
        app.buttons["endSet"].tap()
        XCTAssertTrue(app.staticTexts["setTitle"].waitForExistence(timeout: 4))
        XCTAssertEqual(app.staticTexts["setTitle"].label, "Set ended")
        app.buttons["repeatSet"].tap()
        XCTAssertTrue(app.staticTexts["line-welcome"].waitForExistence(timeout: 4))
        XCTAssertEqual(app.staticTexts["target"].label, "/ 8")
        app.buttons["endSet"].tap()
    }

    @MainActor
    func testCancelAndCloseEarly() {
        let app = openStudio()
        app.buttons["editSet"].tap()
        app.buttons["move-0"].tap()
        app.buttons["Increase reps"].tap()
        app.buttons["cancelChanges"].tap()
        XCTAssertEqual(app.staticTexts["exerciseName"].label, "Push-up coaching")
        XCTAssertTrue(app.staticTexts["setTarget"].label.contains("45 sec"))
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
