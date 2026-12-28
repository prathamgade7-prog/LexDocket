import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"worker"))
from core import *
class Tests(unittest.TestCase):
 def test_relevance(self):
  self.assertTrue(relevant("Motor Vehicles Act, 1988"));self.assertTrue(relevant("MACT appeal"));self.assertFalse(relevant("contract dispute"))
 def test_pages(self):
  data=list(chunks(["a "*2000,"second"]))
  self.assertEqual(data[-1],(2,"second"));self.assertTrue(all(len(s)<=2000 for _,s in data))
 def test_sparse(self):
  self.assertEqual(sparse("motor motor accident")["indices"],sorted(sparse("motor accident")["indices"]))
  self.assertIn(1+math.log(2),sparse("motor motor accident")["values"])
 def test_stable_id(self):
  self.assertEqual(point_id("x","y",1),point_id("x","y",1));self.assertNotEqual(point_id("x","y",1),point_id("x","z",1))
if __name__=="__main__":unittest.main()
