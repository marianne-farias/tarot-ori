import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../theme/colors";

export default function OnboardingControls({
  activeDot,
  primaryLabel,
  secondaryLabel,
  onPrimaryPress,
  onSecondaryPress
}) {
  return (
    <View style={styles.wrapper}>
      <Pressable style={styles.primaryButton} onPress={onPrimaryPress}>
        <Text style={styles.primaryText}>{primaryLabel}</Text>
      </Pressable>
      <View style={styles.dots}>
        {[0, 1, 2].map((dot) => (
          <View
            key={dot}
            style={[styles.dot, activeDot === dot && styles.activeDot]}
          />
        ))}
      </View>
      <Pressable style={styles.secondaryButton} onPress={onSecondaryPress}>
        <Text
          style={[
            styles.secondaryText,
            secondaryLabel.includes("Login") && styles.loginText
          ]}
        >
          {secondaryLabel}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    gap: 10,
    height: 93,
    left: "50%",
    marginLeft: -92.5,
    position: "absolute",
    top: 652,
    width: 185
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: colors.brandSecondaryLight,
    borderRadius: 25,
    height: 34,
    justifyContent: "center",
    width: 185
  },
  primaryText: {
    color: colors.textPrimaryDark,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
    textTransform: "uppercase"
  },
  dots: {
    flexDirection: "row",
    gap: 4,
    height: 5,
    width: 39
  },
  dot: {
    backgroundColor: colors.textSecondaryDark,
    borderRadius: 3,
    height: 5,
    width: 5
  },
  activeDot: {
    backgroundColor: colors.textSecondaryLight,
    borderRadius: 30,
    width: 21
  },
  secondaryButton: {
    alignItems: "center",
    height: 34,
    justifyContent: "center",
    width: 185
  },
  secondaryText: {
    color: colors.brandSecondaryLight,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 22,
    textAlign: "center",
    textTransform: "uppercase"
  },
  loginText: {
    color: colors.textTertiaryLight,
    textTransform: "none",
    width: 220
  }
});
