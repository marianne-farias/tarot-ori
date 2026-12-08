import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import OnboardingScreen from "./src/screens/OnboardingScreen";
import SplashScreen from "./src/screens/SplashScreen";

const slides = [
  {
    id: "splash",
    type: "splash"
  },
  {
    id: "answers",
    title: "Nem todas as respostas vêm de fora.",
    body: "Algumas já vivem\ndentro de você.",
    action: "Continuar",
    secondaryAction: "Pular",
    activeDot: 0,
    imageVariant: "oracle"
  },
  {
    id: "space",
    title: "Um espaço para ouvir sua própria sabedoria.",
    body: "• Tire cartas\n• Registre sonhos\n• Escreva intuições\n• Acompanhe sua jornada",
    action: "Continuar",
    secondaryAction: "Pular",
    activeDot: 1,
    imageVariant: "feature"
  },
  {
    id: "ori",
    title: "Os orixás não conduzem sua história.",
    body: "Eles representam forças ancestrais que atravessam a jornada do seu ori.",
    action: "Começar",
    secondaryAction: "Já tenho conta. Fazer Login.",
    activeDot: 2,
    eyebrow: "A sabedoria que te habita",
    imageVariant: "ori"
  }
];

export default function App() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentSlide = slides[currentIndex];

  function goNext() {
    setCurrentIndex((index) => Math.min(index + 1, slides.length - 1));
  }

  function skipIntro() {
    setCurrentIndex(slides.length - 1);
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      {currentSlide.type === "splash" ? (
        <SplashScreen onStart={goNext} />
      ) : (
        <OnboardingScreen
          slide={currentSlide}
          onPrimaryPress={goNext}
          onSecondaryPress={skipIntro}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  }
});
